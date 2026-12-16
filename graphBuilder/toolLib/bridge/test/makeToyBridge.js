'use strict';

// Two made-up standards in a new database, and the bridge tool on them. The nodes' first numbers are
// their whole vectors, so which card is near which element can be seen here.

const path = require('path');

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const makeBridge = require('../bridge');
const { openPluginCaller } = require('../../../frameworkLib/pluginCaller/pluginCaller');
const { writeBlockText } = require('../../../frameworkLib/validators/lib/blockText/blockText');
const { vectorIdFor } = require('../../../frameworkLib/validators/lib/vectorId');
const { makeTestStores, countRows } = require('../../../frameworkLib/stores/test/makeTestStores');

const extraPluginFolderList = [path.join(__dirname, '..', '..', '..', 'test', 'parts')];

const embeddingDims = 1024;
const embeddingModelVersion = 'model-a';

const sourceRowList = [
	{ stableId: 'toysource:door', name: 'Door', description: 'A way in.', numbers: [0, 1, 0, 0], sameAs: 'toytarget:door' },
	{ stableId: 'toysource:ghost', name: 'Ghost', description: 'Near nothing.', numbers: [0, 0, 0, 1], sameAs: 'toytarget:gone' },
	{ stableId: 'toysource:lamp', name: 'Lamp', description: 'A light.', numbers: [1, 0, 0, 0] },
	{ stableId: 'toysource:sky', name: 'Sky', description: 'What is above.', numbers: [0, 0, 1, 0] },
];
const cardRowList = [
	{ stableId: 'card:1', name: 'Lamp Name', propertyDefinition: 'What a lamp is called.', numbers: [1, 0, 0, 0] },
	{ stableId: 'card:2', name: 'Lamp Size', propertyDefinition: 'How big a lamp is.', numbers: [9, 1, 0, 0] },
	{ stableId: 'card:3', name: 'Door Name', propertyDefinition: 'What a door is called.', numbers: [0, 1, 0, 0] },
	{ stableId: 'card:4', name: 'Door Size', propertyDefinition: 'How big a door is.', numbers: [0, 9, 1, 0] },
	{ stableId: 'card:5', name: 'Sky Colour', propertyDefinition: 'What colour the sky is.', numbers: [0, 0, 1, 0] },
];

// --------------------------------------------------
// BLOCKS

const makeVector = ({ name, numbers }) => {
	const numberList = new Float32Array(embeddingDims);
	numberList.set(numbers);
	const vectorBuffer = Buffer.from(numberList.buffer);
	const textFacts = { embeddingModelVersion, embeddingDims, sourceText: name };
	return { vectorId: vectorIdFor(textFacts), vectorBuffer, ...textFacts };
};

const makeNode = ({ stableId, sourceName, role, labels, numbers, ...propertyByName }) => ({
	stableId,
	sourceName,
	role,
	labels,
	propertyByName: numbers ? { ...propertyByName, searchText: propertyByName.name } : propertyByName,
	...(numbers && { embeddingRef: makeVector({ name: propertyByName.name, numbers }).vectorId }),
});

// Each standard has a root, and its elements stand under it.
const makeBaseBlock = ({ standardKey, sourceName, elementList, hubNodeList = [] }) => {
	const rootId = `${standardKey}:root`;
	const rootNode = makeNode({
		stableId: rootId,
		sourceName,
		role: 'DmeStandardRoot',
		labels: ['ForgedNode', 'StandardBase', 'DmeStandardRoot'],
		name: sourceName,
	});
	return writeBlockText({
		header: {
			kind: 'header',
			blockType: 'standardBase',
			serializerVersion: '2',
			standardKey,
			version: '1',
			stableUriPropertyName: 'id',
			resolutionKey: 'id',
			embeddingRefGrammar: 2,
			embeddingModelVersion,
			embeddingEncoding: 'base64',
			embeddingDtype: 'float32',
			embeddingByteOrder: 'little-endian',
			embeddingDims,
		},
		nodeList: [rootNode, ...elementList.map((element) => makeNode({ ...element, sourceName, parentId: rootId })), ...hubNodeList],
		edgeList: elementList.map(({ stableId }) => ({
			edgeType: 'HAS_PROPERTY',
			fromStableId: rootId,
			toStableId: stableId,
			fromSourceName: sourceName,
			toSourceName: sourceName,
			propertyByName: { provenanceTier: 'structural' },
		})),
		requiredSchemaBlockRefIdList: null,
	}).block;
};

const makeSourceBlock = () =>
	makeBaseBlock({
		standardKey: 'toysource',
		sourceName: 'ToySource',
		elementList: sourceRowList.map((row) => ({
			...row,
			role: 'DmeProperty',
			labels: ['ForgedNode', 'StandardBase', 'ToyProperty'],
		})),
	});

const makeTargetBlock = () =>
	makeBaseBlock({
		standardKey: 'toytarget',
		sourceName: 'ToyTarget',
		elementList: [
			{ stableId: 'toytarget:door', role: 'DmeProperty', labels: ['ForgedNode', 'StandardBase'], name: 'door' },
		],
		hubNodeList: [
			makeNode({
				stableId: 'hub',
				sourceName: 'ToyTarget',
				role: 'HubDefinition',
				labels: ['ForgedNode', 'StandardBase', 'HubDefinition'],
				hubName: 'ToyTarget',
			}),
			...cardRowList.map((row) =>
				makeNode({
					...row,
					sourceName: 'ToyTarget',
					role: 'HubReference',
					labels: ['ForgedNode', 'StandardBase', 'HubReference'],
					referenceTier: 'property',
				}),
			),
		],
	});

// --------------------------------------------------
// THE TOOL, WITH ONE PAIRING CHANGED AS A TEST NEEDS

const changePairings = ({ callPlugin, pairingName, pairingChanges }) => (call, callback) => {
	callPlugin(call, (err, result) => {
		if (err || call.methodName !== 'listPairings') {
			callback(err, result);
			return;
		}
		callback('', {
			pairingList: result.pairingList
				.filter((pairing) => pairing.pairingName === pairingName)
				.map((pairing) => ({ ...pairing, ...pairingChanges })),
		});
	});
};

const makeToyBridge = (callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => makeTestStores((testStores) => next('', { ...args, ...testStores })));

	taskList.push((args, next) => {
		openPluginCaller({ extraPluginFolderList }, (err, pluginCaller) => next(err, { ...args, ...pluginCaller }));
	});

	taskList.push((args, next) => {
		const sourceBlock = makeSourceBlock();
		const targetBlock = makeTargetBlock();
		const forgeResult = {
			blockList: [sourceBlock, targetBlock],
			vectorList: [...sourceRowList, ...cardRowList].map(makeVector),
			producedBy: 'test',
		};
		args.stores.saveForgeResult(forgeResult, (err) => next(err, { ...args, sourceBlock, targetBlock }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { stores, callPlugin, databaseFilePath, sourceBlock, targetBlock } = args;

		const baseBlockRefIdByStandardKey = {
			toysource: sourceBlock.schemaBlockRefId,
			toytarget: targetBlock.schemaBlockRefId,
		};

		const runBridge = (
			{
				pairingName,
				pairingChanges = {},
				spendGuard,
				preferredBlockRefIdList = [],
				baseBlockRefIdByStandardKey: changedIds,
				...otherJudge
			},
			whenRun,
		) => {
			const bridge = makeBridge({
				stores,
				callPlugin: changePairings({ callPlugin, pairingName, pairingChanges }),
				spendGuard,
				settings: { plugins: { extraPluginFolderList } },
			});
			const request = {
				sourceKey: 'toysource',
				targetKey: 'toytarget',
				baseBlockRefIdByStandardKey: changedIds || baseBlockRefIdByStandardKey,
				preferredBlockRefIdList,
				recipeName: 'toy',
				...otherJudge,
			};
			bridge.run(request, whenRun);
		};
		const count = (tableName) => countRows({ databaseFilePath, tableName });
		callback('', { stores, runBridge, count, baseBlockRefIdByStandardKey });
	});
};

module.exports = { makeToyBridge };
