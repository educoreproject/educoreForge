'use strict';

// Can the publisher's source of one standard be rebuilt from the gold's base block? It needs no graph.
//
//     node --max-old-space-size=14000 devTools/benchTests/rebuildOne.js --standardKey=case --databaseFilePath=PATH
//
// With --layerKey=NAME it's one layer of that standard instead, read from the files that the layer's gold block names.
// It prints promotion's numbers, and the first ten statements that are lost and invented. --shownCount=N shows N.
// To see it fail, change a copy of the block's nodes or of the source: --changedNode=stableId:propertyName=value sets one
// text as it is read, in the block or in the base block below a layer, and --sourceFolder=PATH reads the source from another folder. --wrongOwner=EDGE_TYPE lets every
// edge of that type begin at a wrong node.

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openStores } = require('../../frameworkLib/stores/stores');
const { readWholeBlock } = require('../../frameworkLib/validators/lib/blockText/blockText');
const { openPluginCaller } = require('../../frameworkLib/pluginCaller/pluginCaller');
const { findSourceFolder } = require('../../toolLib/promotion/lib/findSourceFolder');
const makeOpenStandard = require('../../toolLib/forge/lib/openStandard');
const makeCompareStandard = require('../../toolLib/promotion/lib/compareStandard');
const { findGoldBase, findGoldLayer } = require('./lib/goldPair');

const { values } = commandLineParser.getParameters();
const { standardKey = [], layerKey = [], databaseFilePath = [], sourceFolder = [], changedNode = [], wrongOwner = [] } = values;
const { shownCount = ['10'] } = values;
const isLayer = layerKey.length > 0;
const pluginName = isLayer ? `${standardKey[0]}/layers/${layerKey[0]}` : standardKey[0];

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

const openBlock = ({ stores, goldBlock }, callback) => {
	if (!goldBlock) {
		callback(`the gold has no block of ${pluginName}`);
		return;
	}
	stores.getBlock({ schemaBlockRefId: goldBlock.schemaBlockRefId }, (err, blockRow) => {
		callback(err, err ? undefined : readWholeBlock({ blockRow }));
	});
};

taskList.push((args, next) => {
	const goldBlock = findGoldBase({ standardKey: standardKey[0] });
	openBlock({ stores: args.stores, goldBlock }, (err, baseBlock) => next(err, { ...args, baseBlock, block: baseBlock }));
});

taskList.push((args, next) => {
	if (!isLayer) {
		next('', args);
		return;
	}
	const goldBlock = findGoldLayer({ standardKey: standardKey[0], layerKey: layerKey[0] });
	openBlock({ stores: args.stores, goldBlock }, (err, block) => next(err, { ...args, block }));
});

taskList.push((args, next) => {
	args.stores.close();
	if (!isLayer) {
		next('', args);
		return;
	}
	const { snapshotKey } = [...args.block.nodeByStableId.values()].find(({ role }) => role === 'DmeLayerRoot').propertyByName;
	const snapshotPath = findSourceFolder({ settings, pluginName, snapshotKey });
	next(snapshotPath ? '' : `${pluginName} has no folder sourceFiles/${snapshotKey}`, { ...args, snapshotPath });
});

// --------------------------------------------------
// DAMAGE IT, IF ASKED

taskList.push((args, next) => {
	const findNode = (stableId) => args.block.nodeByStableId.get(stableId) || args.baseBlock.nodeByStableId.get(stableId);
	const changeList = changedNode.map((text) => /^(.+):([^:=]+)=(.*)$/.exec(text));
	const wrongIndex = changeList.findIndex((change) => !change || !findNode(change[1]));
	if (wrongIndex !== -1) {
		next(`--changedNode=${changedNode[wrongIndex]} names no node`);
		return;
	}
	changeList.forEach(([, stableId, propertyName, propertyValue]) => {
		findNode(stableId).propertyByName[propertyName] = propertyValue;
	});
	next('', args);
});

// Each owner gets what the next one had.
const moveToWrongOwners = ({ block, edgeType }) => {
	const movedList = block.edgeList.filter((edge) => edge.edgeType === edgeType);
	const ownerList = [...new Set(movedList.map(({ fromStableId }) => fromStableId))];
	const otherStableId = [...block.nodeByStableId.keys()].find((stableId) => !ownerList.includes(stableId));
	const wrongOwnerList = ownerList.length > 1 ? [...ownerList.slice(1), ownerList[0]] : [otherStableId];
	const wrongOwnerByOwner = new Map(ownerList.map((stableId, index) => [stableId, wrongOwnerList[index]]));
	movedList.forEach((edge) => {
		edge.fromStableId = wrongOwnerByOwner.get(edge.fromStableId);
	});
	return movedList.length;
};

taskList.push((args, next) => {
	const emptyEdgeType = wrongOwner.find((edgeType) => moveToWrongOwners({ block: args.block, edgeType }) === 0);
	next(emptyEdgeType ? `--wrongOwner=${emptyEdgeType}: the block has no such edge` : '', args);
});

// --------------------------------------------------
// COMPARE

taskList.push((args, next) => {
	const { callPlugin, snapshotPath, baseBlock, block } = args;
	const endpointList = isLayer
		? block.edgeList
				.flatMap(({ fromStableId, toStableId }) => [fromStableId, toStableId])
				.filter((stableId) => baseBlock.nodeByStableId.has(stableId))
		: [];
	const request = {
		pluginName,
		sourceFolder: sourceFolder[0] || snapshotPath,
		nodeList: [...block.nodeByStableId.values()],
		edgeList: block.edgeList,
		endpointByStableId: new Map(endpointList.map((stableId) => [stableId, baseBlock.nodeByStableId.get(stableId)])),
		baseNodeList: isLayer ? [...baseBlock.nodeByStableId.values()] : undefined,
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
		`${roundTripClean ? 'clean' : 'NOT CLEAN'}  ${pluginName}  ${sourceStatementCount} source  ${graphStatementCount} graph  ${explicitlyOmittedTotal} left out  ${lostTotal} lost  ${inventedTotal} invented`
	);
	const showList = ({ listName, statementList }) =>
		statementList
			.slice(0, Number(shownCount[0]))
			.forEach((statement) => console.log(`  ${listName}: ${JSON.stringify(statement)}`));
	showList({ listName: 'lost', statementList: verdict.lostList });
	showList({ listName: 'invented', statementList: verdict.inventedList });
	process.exitCode = roundTripClean ? 0 : 1;
});
