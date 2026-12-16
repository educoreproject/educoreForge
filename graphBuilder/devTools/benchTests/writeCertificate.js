'use strict';

// Writes on a graph what promotion writes on a gold, and looks at what is there then. The container keeps its name. Only
// for a graph made for a test: its name on the passport is wrong afterwards.
//
//     devTools/withDockerLease.sh --memoryGiB=4 --label=writeCertificate -- node devTools/benchTests/writeCertificate.js
//         --graphName=DEV_gb_<lane>_<what>

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const makeGraphAccess = require('../../frameworkLib/graphAccess/graphAccess');
const graphSettings = require('../../frameworkLib/graphAccess/test/graphSettings.json');
const { validate } = require('../../frameworkLib/validators/graph/graph');
const { readGraphFacts } = require('../../toolLib/promotion/lib/readGraphFacts');
const { writePromotion } = require('../../toolLib/promotion/lib/writePromotion');

const newGraphName = 'GOLD_EVAL_writeCertificate';

const say = (text) => process.stderr.write(`${text}\n`);
process.global = { xLog: { status: say, error: say } };

const [graphName = ''] = commandLineParser.getParameters().values.graphName || [];
if (!graphName.startsWith('DEV_gb_')) {
	say('writeCertificate: --graphName must be a graph made for a test: DEV_gb_…');
	process.exit(1);
}

const graphAccess = makeGraphAccess({ settings: { graph: graphSettings } });

// made up, as if one standard had been compared
const roundTrip = {
	...{ subjectKey: 'madeUp', isLayer: false, omissionText: 'What is outside.', explicitlyOmittedByKind: { outside: 1 } },
	...{ sourceStatementCount: 3, graphStatementCount: 2, inventedTotal: 0, lostTotal: 0, explicitlyOmittedTotal: 1 },
};

const lookCypher = `
	CALL () { MATCH (p:GraphProvenance) RETURN p.graphName AS graphName, p.scratchGraphName AS scratchGraphName,
		p.vectorIndexNameList AS passportIndexList }
	CALL () { MATCH (a:BuildAttestation) WHERE a.gate IN ['goldEvalCheck', 'roundTrip', 'fidelity']
		WITH a ORDER BY a.gate
		RETURN collect(a.gate + ' ' + a.verdict + ' ' + a.writtenOnChannel + ' ' + (a:ForgedNode)) AS checkedList }
	RETURN graphName, scratchGraphName, passportIndexList, checkedList`;
const indexCypher = `SHOW INDEXES YIELD name, type WHERE type = 'VECTOR' RETURN collect(name) AS indexNameList`;

const taskList = new taskListPlus();

taskList.push((args, next) => {
	graphAccess.openGraph({ graphName }, (err, graphHandle) => next(err, { ...args, graphHandle }));
});
taskList.push((args, next) => {
	readGraphFacts({ graphHandle: args.graphHandle }, (err, graphFacts) => next(err, { ...args, graphFacts }));
});
taskList.push((args, next) => {
	const { graphHandle, graphFacts } = args;
	const request = {
		...{ graphHandle, graphFacts, newGraphName, writesCertificate: true, roundTripList: [roundTrip] },
		...{ checkFilePath: '/nowhere/promotionCheck.json', checkFileSha256: 'f'.repeat(64) },
	};
	writePromotion({ graphAccess })(request, (err) => next(err, args));
});
taskList.push((args, next) => {
	validate({ graphHandle: args.graphHandle }, (err, result) => next(err, { ...args, ...result }));
});
taskList.push((args, next) => {
	args.graphHandle.runQuery({ cypher: lookCypher, readOnly: true }, (err, result) => next(err, { ...args, look: err || result.rowList[0] }));
});
taskList.push((args, next) => {
	args.graphHandle.runQuery({ cypher: indexCypher, readOnly: true }, (err, result) => next(err, { ...args, index: err || result.rowList[0] }));
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		say(`writeCertificate: ${err}`);
		process.exit(1);
	}
	const { graphFacts, problemList, look, index } = args;
	say(JSON.stringify({ problemList, ...look, ...index }, null, '\t'));
	const sameIndexes = look.passportIndexList.join() === [...index.indexNameList].sort().join();
	const wanted = ['fidelity pass channelA true', 'goldEvalCheck pass promotionStamp false', 'roundTrip pass channelA true'];
	const isRight =
		problemList.length === 0 &&
		sameIndexes &&
		look.graphName === newGraphName &&
		look.scratchGraphName === (graphFacts.passport.scratchGraphName || graphFacts.passport.graphName) &&
		look.checkedList.join() === wanted.join();
	say(isRight ? 'all right' : 'WRONG');
	process.exit(isRight ? 0 : 1);
});
