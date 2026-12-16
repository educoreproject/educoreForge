'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { promoteGraph } = require('../lib/promoteGraph');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

process.global = { xLog: { status: () => {}, error: () => {} } };

// --------------------------------------------------
// A GRAPH THAT IS ONLY ITS ANSWERS

const passport = { graphName: 'DEV_pets', manifestRefId: 'm1', embeddingDims: 3, judgeIdentityList: [], graphContractSha256: 'c0ffee' };
const petsRoot = { sourceName: 'Pets', standardKey: 'madeUpPets', snapshotKey: '01', standardName: 'Made-up Pets', standardFamily: 'Pets', version: '1.0' };
const rowListByText = [
	['GraphProvenance)', [{ passport }]],
	['DmeStandardRoot', [petsRoot]],
	['forgeCensus', [{ verdict: 'pass' }]],
	['bridge-debug', [{ linkCount: 0, shownLinkList: [] }]],
];

const promotionResultFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'promoteGraph-'));
const settings = { promotion: { promotionResultFolder }, plugins: { extraPluginFolderList: [] } };

// each case gets its own, with what was done to it
const makeCase = ({ wasStopped = false, problemListInTurn = [], renameError = '' }) => {
	const doneList = [];
	const recordList = [];
	const note = (what, answer = {}, err = '') => (request, callback) => {
		doneList.push(what);
		callback(err, answer);
	};
	const graphHandle = {
		graphName: 'DEV_pets',
		wasStopped,
		runQuery: ({ cypher }, callback) => {
			const [, rowList = []] = rowListByText.find(([text]) => cypher.includes(text)) || [];
			callback('', { rowList });
		},
		close: (callback) => note('close')({}, callback),
	};
	const graphAccess = {
		listGraphs: (request, callback) => callback('', { graphList: [{ graphName: 'DEV_pets' }, { graphName: 'DEMO_taken' }] }),
		openGraph: (request, callback) => callback('', graphHandle),
		dropSearchIndexes: note('drop'),
		makeSearchIndexes: ({ graphName }, callback) => note(`index ${graphName}`, { vectorIndexNameList: ['b', 'a'] })({}, callback),
		writeRecords: ({ nodeList }, callback) => {
			recordList.push(...nodeList);
			note('write')({}, callback);
		},
		renameGraph: ({ newGraphName }, callback) => note(`rename ${newGraphName}`, {}, renameError)({}, callback),
		stopGraph: ({ graphName }, callback) => note(`stop ${graphName}`)({}, callback),
	};
	const validateGraph = (request, callback) => callback('', { problemList: problemListInTurn.shift() || [] });
	return { doneList, recordList, promote: promoteGraph({ graphAccess, settings, validateGraph, callPlugin: undefined, standardKeyList: ['madeUpPets'] }) };
};

const aProblem = [{ ruleName: 'aRule', message: 'nodes without a name', count: 2, exampleList: ['x', 'y'] }];

const taskList = new taskListPlus();
const addCase = ({ setting = {}, request }, check) => {
	taskList.push((args, next) => {
		const oneCase = makeCase(setting);
		oneCase.promote({ graphName: 'DEV_pets', ...request }, (err, result) => {
			check({ err, result, ...oneCase });
			next('', args);
		});
	});
};

// --------------------------------------------------
// THE CASES

addCase({ request: { newGraphName: 'DEMO_pets' }, setting: { wasStopped: true } }, ({ err, result, doneList, recordList }) => {
	checkEqual('it passes', [err, result.passed, result.graphName, result.manifestId], ['', true, 'DEMO_pets', 'm1']);
	checkEqual('only what its kind asks', result.checkList, [{ checkName: 'soundGraph', passed: true, reasonList: [] }]);
	checkEqual('in this order, and stopped again', doneList, ['drop', 'index DEMO_pets', 'write', 'rename DEMO_pets', 'close', 'stop DEMO_pets']);
	checkEqual('a demo gets no certificate', recordList.map(({ propertyByName }) => propertyByName), [
		{ graphName: 'DEMO_pets', scratchGraphName: 'DEV_pets', vectorIndexNameList: ['a', 'b'] },
	]);
	checkEqual('its folder', result.resultFolderPath, path.join(promotionResultFolder, 'DEMO_pets'));
	const written = JSON.parse(fs.readFileSync(path.join(promotionResultFolder, 'DEMO_pets', 'promotionCheck.json'), 'utf8'));
	checkEqual('its file names the graph contract', written.graphContractSha256, 'c0ffee');
	checkEqual('and each standard with its family and version', written.standardList, [petsRoot]);
});

addCase({ request: { newGraphName: 'DEMO_bad' }, setting: { problemListInTurn: [aProblem] } }, ({ err, result, doneList }) => {
	checkEqual('a wrong graph keeps its name', [err, result.passed, result.graphName], ['', false, 'DEV_pets']);
	checkIncludes('and says why', result.checkList[0].reasonList.join(), 'nodes without a name: 2, such as x, y');
	checkEqual('nothing is done to it', doneList, ['close']);
});

addCase({ request: { newGraphName: 'DEMO_broken' }, setting: { problemListInTurn: [[], aProblem] } }, ({ err, doneList }) => {
	checkIncludes('wrong after writing', err, 'after writing on it, the graph is wrong');
	checkIncludes('what to do then', err, 'tear it down and replay its manifest');
	checkEqual('it is not renamed', doneList.includes('rename DEMO_broken'), false);
	checkEqual('the folder loses the name', fs.existsSync(path.join(promotionResultFolder, 'DEMO_broken')), false);
});

addCase({ request: { newGraphName: 'DEMO_stuck' }, setting: { renameError: 'docker said no' } }, ({ err, doneList }) => {
	checkIncludes('the rename fails', err, 'docker said no');
	checkEqual('and the graph is closed', doneList.slice(-1), ['close']);
});

addCase({ request: { newGraphName: 'DEMO_taken' } }, ({ err }) => {
	checkIncludes('a name that is taken', err, 'there is a graph DEMO_taken already');
});

addCase({ request: { newGraphName: 'GOLD_pets', replacesGraphName: 'none' } }, ({ err }) => {
	checkIncludes('a kind it cannot become', err, 'gold is made from goldEval');
});

addCase({ request: { newGraphName: 'GOLD_EVAL_pets', replacesGraphName: 'GOLD_nothere' } }, ({ err, doneList }) => {
	checkIncludes('an old gold nobody knows', err, "what GOLD_nothere held isn't known: there is no file");
	checkEqual('is found before the graph is opened', doneList, []);
});

// what is left of a demo that was torn down
taskList.push((args, next) => {
	fs.mkdirSync(path.join(promotionResultFolder, 'DEMO_again'));
	next('', args);
});
addCase({ request: { newGraphName: 'DEMO_again' } }, ({ result }) => {
	checkEqual("a demo's name can be used again", result.passed, true);
});

// the plugin's files are missing: one check refuses, and the two after it are still asked
addCase({ request: { newGraphName: 'GOLD_EVAL_pets', replacesGraphName: 'none' } }, ({ result }) => {
	checkEqual(
		'all four are asked',
		result.checkList.map(({ checkName, passed }) => `${checkName} ${passed}`),
		['soundGraph true', 'rebuiltSources false', 'testJudge true', 'nothingMissing true']
	);
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(promotionResultFolder, { recursive: true });
	finish(err);
});
