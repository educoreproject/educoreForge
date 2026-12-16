'use strict';

// Breaks each rule of the graph validator once, in a graph that is right and has two standards and a hub, and
// looks whether the validator names that rule and no other. It takes each damage back. Only for a graph made
// for a test.
//
//     devTools/withDockerLease.sh --memoryGiB=3 --label=damageGraph -- node devTools/benchTests/damageGraph.js
//         --graphName=DEV_gb_<lane>_<what>

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const makeGraphAccess = require('../../frameworkLib/graphAccess/graphAccess');
const graphSettings = require('../../frameworkLib/graphAccess/test/graphSettings.json');
const { validate } = require('../../frameworkLib/validators/graph/graph');
const { ruleList } = require('../../frameworkLib/validators/graph/graph.rules.json');
const { damageList } = require('./lib/graphDamage.json');

const say = (text) => process.stderr.write(`${text}\n`);
process.global = { xLog: { status: say, error: say } };

const [graphName = ''] = commandLineParser.getParameters().values.graphName || [];
if (!graphName.startsWith('DEV_gb_')) {
	say('damageGraph: --graphName must be a graph made for a test: DEV_gb_…');
	process.exit(1);
}

const untriedList = ruleList.map(({ ruleName }) => ruleName).filter((ruleName) => !damageList.some((oneDamage) => oneDamage.ruleName === ruleName));
const taskList = new taskListPlus();
const wrongList = untriedList.map((ruleName) => `${ruleName}: no damage for it`);

const lookAt = ({ graphHandle, what, expected }, callback) => {
	validate({ graphHandle }, (err, result) => {
		const problemList = err ? [] : result.problemList;
		const found = err || problemList.map(({ ruleName }) => ruleName).join(', ');
		const isRight = found === expected;
		if (!isRight) {
			wrongList.push(what);
		}
		const shown = problemList.map(({ ruleName, count, exampleList }) => `${ruleName} ${count}: ${exampleList[0]}`).join(' | ');
		say(`${isRight ? 'right' : 'WRONG'}  ${what}: ${err || shown || 'no problem'}`);
		callback('');
	});
};

taskList.push((args, next) => {
	makeGraphAccess({ settings: { graph: graphSettings } }).openGraph({ graphName }, (err, graphHandle) => next(err, { graphHandle }));
});
taskList.push((args, next) => lookAt({ ...args, what: 'before', expected: '' }, () => next('', args)));

damageList.forEach(({ ruleName, damage, undo }) => {
	taskList.push((args, next) => args.graphHandle.runQuery({ cypher: damage }, (err) => next(err && `${ruleName}: ${err}`, args)));
	taskList.push((args, next) => lookAt({ ...args, what: ruleName, expected: ruleName }, () => next('', args)));
	taskList.push((args, next) => args.graphHandle.runQuery({ cypher: undo }, (err) => next(err && `${ruleName}, undo: ${err}`, args)));
});
taskList.push((args, next) => lookAt({ ...args, what: 'after', expected: '' }, () => next('', args)));

pipeRunner(taskList.getList(), {}, (err, args) => {
	const isRight = !err && wrongList.length === 0;
	say(isRight ? `all right: ${damageList.length} damages, each found by its own rule` : `WRONG: ${err || wrongList.join(', ')}`);
	process.exit(isRight ? 0 : 1);
});
