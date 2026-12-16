'use strict';

// Can the publisher's source of one standard be rebuilt from the gold's base block? It needs no graph.
//
//     node --max-old-space-size=14000 devTools/benchTests/rebuildOne.js --standardKey=case --databaseFilePath=PATH
//
// It prints promotion's numbers, and the first ten statements that are lost and invented. --shownCount=N shows N.
// To see it fail, change a copy of the block's nodes or of the source: --changedNode=stableId:propertyName=value sets one
// text in the block as it is read, and --sourceFolder=PATH reads the source from another folder.

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openStores } = require('../../frameworkLib/stores/stores');
const { readWholeBlock } = require('../../frameworkLib/validators/lib/blockText/blockText');
const { openPluginCaller } = require('../../frameworkLib/pluginCaller/pluginCaller');
const makeOpenStandard = require('../../toolLib/forge/lib/openStandard');
const makeCompareStandard = require('../../toolLib/promotion/lib/compareStandard');
const { findGoldBase } = require('./lib/goldPair');

const { values } = commandLineParser.getParameters();
const { standardKey = [], databaseFilePath = [], sourceFolder = [], changedNode = [], shownCount = ['10'] } = values;

const settings = { plugins: { extraPluginFolderList: [] } };

const taskList = new taskListPlus();

// --------------------------------------------------
// OPEN THE STANDARD AND ITS BLOCK

taskList.push((args, next) => {
	const hasBoth = standardKey.length === 1 && databaseFilePath.length === 1;
	next(hasBoth ? '' : 'give --standardKey and --databaseFilePath', args);
});

taskList.push((args, next) => {
	openPluginCaller(settings.plugins, (err, pluginCaller) => next(err, { ...args, ...pluginCaller }));
});

taskList.push((args, next) => {
	makeOpenStandard({ callPlugin: args.callPlugin, settings })({ standardKey: standardKey[0] }, (err, opened) => {
		next(err, { ...args, ...opened });
	});
});

taskList.push((args, next) => {
	openStores({ databaseFilePath: databaseFilePath[0] }, (err, stores) => next(err, { ...args, stores }));
});

taskList.push((args, next) => {
	const { schemaBlockRefId } = findGoldBase({ standardKey: standardKey[0] });
	args.stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
		args.stores.close();
		next(err, { ...args, block: err ? undefined : readWholeBlock({ blockRow }) });
	});
});

// --------------------------------------------------
// DAMAGE IT, IF ASKED

taskList.push((args, next) => {
	const { nodeByStableId } = args.block;
	const changeList = changedNode.map((text) => /^(.+):([^:=]+)=(.*)$/.exec(text));
	const wrongIndex = changeList.findIndex((change) => !change || !nodeByStableId.has(change[1]));
	if (wrongIndex !== -1) {
		next(`--changedNode=${changedNode[wrongIndex]} names no node`);
		return;
	}
	changeList.forEach(([, stableId, propertyName, propertyValue]) => {
		nodeByStableId.get(stableId).propertyByName[propertyName] = propertyValue;
	});
	next('', args);
});

// --------------------------------------------------
// COMPARE

taskList.push((args, next) => {
	const { callPlugin, snapshotPath, block } = args;
	const request = {
		pluginName: standardKey[0],
		sourceFolder: sourceFolder[0] || snapshotPath,
		nodeList: [...block.nodeByStableId.values()],
		edgeList: block.edgeList,
		endpointByStableId: new Map(),
	};
	makeCompareStandard({ callPlugin })(request, (err, compared) => next(err, { ...args, ...compared }));
});

pipeRunner(taskList.getList(), {}, (err, { verdict } = {}) => {
	if (err) {
		console.error(`rebuildOne: ${err}`);
		process.exitCode = 1;
		return;
	}
	const { roundTripClean, sourceStatementCount, graphStatementCount, explicitlyOmittedTotal, lostTotal, inventedTotal } = verdict;
	console.log(
		`${roundTripClean ? 'clean' : 'NOT CLEAN'}  ${standardKey[0]}  ${sourceStatementCount} source  ${graphStatementCount} graph  ${explicitlyOmittedTotal} left out  ${lostTotal} lost  ${inventedTotal} invented`
	);
	const showList = ({ listName, statementList }) =>
		statementList
			.slice(0, Number(shownCount[0]))
			.forEach((statement) => console.log(`  ${listName}: ${JSON.stringify(statement)}`));
	showList({ listName: 'lost', statementList: verdict.lostList });
	showList({ listName: 'invented', statementList: verdict.inventedList });
	process.exitCode = roundTripClean ? 0 : 1;
});
