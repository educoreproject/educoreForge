'use strict';

// Asks a graph the four questions that a gold must answer. It writes nothing on the graph and renames nothing.
//
//     devTools/withDockerLease.sh --memoryGiB=4 --label=askFourQuestions -- node --max-old-space-size=14000
//         devTools/benchTests/askFourQuestions.js --graphName=DEV_... [--replacesGraphName=GOLD_...]
//         [--promotionResultFolder=PATH] [--leftOutList=NAME,NAME] [--expectRefused=checkName,checkName]
//
// Without --replacesGraphName there is no old gold to compare with, and nothingMissing wants every standard. With it, its promotionCheck.json is looked for in
// --promotionResultFolder. It ends well when exactly the checks in --expectRefused refuse.

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const makeGraphAccess = require('../../frameworkLib/graphAccess/graphAccess');
const graphSettings = require('../../frameworkLib/graphAccess/test/graphSettings.json');
const { openPluginCaller } = require('../../frameworkLib/pluginCaller/pluginCaller');
const { validate } = require('../../frameworkLib/validators/graph/graph');
const { askChecks } = require('../../toolLib/promotion/lib/askChecks');
const { readOldGold } = require('../../toolLib/promotion/lib/readOldGold');
const { readGraphFacts } = require('../../toolLib/promotion/lib/readGraphFacts');
const { kindList } = require('../../toolLib/promotion/lib/graphKindRules.json');

const { values } = commandLineParser.getParameters();
const { graphName = [], replacesGraphName = ['none'], promotionResultFolder = [''] } = values;
const { leftOutList = [], expectRefused = [] } = values;

const say = (text) => process.stderr.write(`${text}\n`);
process.global = { xLog: { status: say, error: say } };

const settings = {
	graph: graphSettings,
	plugins: { extraPluginFolderList: [] },
	promotion: { promotionResultFolder: promotionResultFolder[0] },
};
const graphAccess = makeGraphAccess({ settings });
const { checkNameList } = kindList.find(({ kindName }) => kindName === 'gold');

const taskList = new taskListPlus();

taskList.push((args, next) => {
	readOldGold({ settings, replacesGraphName: replacesGraphName[0] }, (err, result) => next(err, { ...args, ...result }));
});

taskList.push((args, next) => {
	openPluginCaller(settings.plugins, (err, pluginCaller) => next(err, { ...args, ...pluginCaller }));
});

taskList.push((args, next) => {
	graphAccess.openGraph({ graphName: graphName[0] }, (err, graphHandle) => next(err, { ...args, graphHandle }));
});

taskList.push((args, next) => {
	readGraphFacts({ graphHandle: args.graphHandle }, (err, graphFacts) => next(err, { ...args, graphFacts }));
});

taskList.push((args, next) => {
	const { graphHandle, graphFacts, oldGold, callPlugin, listPlugins } = args;
	const question = {
		...{ checkNameList, graphHandle, graphFacts, leftOutList, oldGold },
		writeRoundTrip: (oneStandard, callback) => callback(''),
	};
	const standardKeyList = listPlugins({ pluginKind: 'forge' });
	askChecks({ graphAccess, callPlugin, standardKeyList, settings, validateGraph: validate })(question, (err, answer) => {
		graphHandle.close((closeErr) => next(err || closeErr, { ...args, answer }));
	});
});

pipeRunner(taskList.getList(), {}, (err, { answer } = {}) => {
	if (err) {
		say(`askFourQuestions: ${err}`);
		process.exit(1);
	}
	const { checkList, noteList, changedMemberList, roundTripList } = answer;
	roundTripList.forEach(({ subjectKey, sourceStatementCount, graphStatementCount, explicitlyOmittedTotal, lostTotal, inventedTotal }) => {
		const inText = `${sourceStatementCount} source  ${graphStatementCount} graph  ${explicitlyOmittedTotal} left out`;
		say(`  ${subjectKey}  ${inText}  ${lostTotal} lost  ${inventedTotal} invented`);
	});
	checkList.forEach(({ checkName, reasonList }) => reasonList.forEach((reason) => say(`  ${checkName}: ${reason}`)));
	noteList.forEach((note) => say(`  note: ${note}`));
	say(`  ${changedMemberList.length} blocks are others than the old gold's`);

	const refusedList = checkList.filter(({ passed }) => !passed).map(({ checkName }) => checkName);
	const isAsExpected = refusedList.join() === checkNameList.filter((checkName) => expectRefused.includes(checkName)).join();
	const refusedText = refusedList.length === 0 ? 'all four pass' : `refused by ${refusedList.join(', ')}`;
	say(`${isAsExpected ? 'as expected' : 'WRONG'}: ${refusedText}`);
	process.exit(isAsExpected ? 0 : 1);
});
