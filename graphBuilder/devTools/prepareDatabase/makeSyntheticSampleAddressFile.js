'use strict';

// Makes the synthetic sample address file: a made-up hub with five cards and a made-up standard judged to
// it, so that every hub table the website reads has rows. Nothing in it is anyone's standard, so it has no
// licence question. The two standards and the judge are the test parts in test/parts (the bridge tool's
// toys): the standard keys toysource and toytarget, and tableJudge, which answers from a table at no cost.
//
//     node devTools/prepareDatabase/makeSyntheticSampleAddressFile.js --addressFilePath=PATH --agentsFromFilePath=PATH
//
// --agentsFromFilePath is an address file holding the publisher's agent row; only that row is taken.
// The forge, the bridge, the store and the publishing tool are the real ones; only the blocks are written
// here, as a forge would write them.

const path = require('path');
const { createHash } = require('crypto');
const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const makeBridge = require('../../toolLib/bridge/bridge');
const makePublishing = require('../../toolLib/publishing/publishing');
const publishingRules = require('../../toolLib/publishing/publishingRules.json');
const makeSpendGuard = require('../../frameworkLib/spendGuard/spendGuard');
const { openPluginCaller } = require('../../frameworkLib/pluginCaller/pluginCaller');
const { makeEmptyAddressFile } = require('../../frameworkLib/stores/stores');
const { writeBlockText } = require('../../frameworkLib/validators/lib/blockText/blockText');
const { vectorIdFor } = require('../../frameworkLib/validators/lib/vectorId');
const { makeTestStores } = require('../../frameworkLib/stores/test/makeTestStores');

const moduleName = 'makeSyntheticSampleAddressFile';

const sampleFacts = {
	extraPluginFolderList: [path.join(__dirname, '..', '..', 'test', 'parts')],
	embeddingDims: 1024,
	embeddingModelVersion: 'synthetic-sample',
	hubName: 'ToyTarget',
	hubVersion: '1',
	meaningAddressStart: 'https://w3id.org/EDUcore/ToyHub/hub/1/',
	publicLabel: 'synthetic-hub-sample',
	registrationStatus: 'Candidate',
};

const meaningOf = (signature) => `${sampleFacts.meaningAddressStart}${signature}`;

// The names are the ones tableJudge's table knows (Lamp to Lamp Name, Door to Door Size). A node's first
// numbers are its whole vector, so which card is near which element can be read here.
const elementRowList = [
	{ stableId: 'toysource:door', name: 'Door', description: 'A way in.', numbers: [0, 1, 0, 0], sameAs: 'toytarget:door' },
	{ stableId: 'toysource:ghost', name: 'Ghost', description: 'Near nothing.', numbers: [0, 0, 0, 1] },
	{ stableId: 'toysource:lamp', name: 'Lamp', description: 'A light.', numbers: [1, 0, 0, 0] },
	{ stableId: 'toysource:sky', name: 'Sky', description: 'What is above.', numbers: [0, 0, 1, 0], sameAs: meaningOf('skyColour') },
];
const domainFacts = { domainId: 'toyDomain', domainName: 'Toy Things', domainUri: meaningOf('toyDomain'), domainDefinition: 'Made-up things for a sample.' };
const cardRowList = [
	{ stableId: meaningOf('lampName'), name: 'Lamp Name', propertyDefinition: 'What a lamp is called.', numbers: [1, 0, 0, 0] },
	{ stableId: meaningOf('lampSize'), name: 'Lamp Size', propertyDefinition: 'How big a lamp is.', numbers: [9, 1, 0, 0] },
	{ stableId: meaningOf('doorName'), name: 'Door Name', propertyDefinition: 'What a door is called.', numbers: [0, 1, 0, 0] },
	{ stableId: meaningOf('doorSize'), name: 'Door Size', propertyDefinition: 'How big a door is.', numbers: [0, 9, 1, 0] },
	{ stableId: meaningOf('skyColour'), name: 'Sky Colour', propertyDefinition: 'What colour the sky is.', numbers: [0, 0, 1, 0] },
];

// --------------------------------------------------
// THE BLOCKS, AS A FORGE WRITES THEM

const makeVector = ({ name, numbers }) => {
	const numberList = new Float32Array(sampleFacts.embeddingDims);
	numberList.set(numbers);
	const textFacts = { embeddingModelVersion: sampleFacts.embeddingModelVersion, embeddingDims: sampleFacts.embeddingDims, sourceText: name };
	return { vectorId: vectorIdFor(textFacts), vectorBuffer: Buffer.from(numberList.buffer), ...textFacts };
};

const makeNode = ({ stableId, sourceName, role, labels, numbers, ...propertyByName }) => ({
	stableId,
	sourceName,
	role,
	labels,
	propertyByName: numbers ? { ...propertyByName, searchText: propertyByName.name } : propertyByName,
	...(numbers && { embeddingRef: makeVector({ name: propertyByName.name, numbers }).vectorId }),
});

const makeBaseBlock = ({ standardKey, sourceName, elementList, hubNodeList = [] }) => {
	const rootId = `${standardKey}:root`;
	const rootNode = makeNode({ stableId: rootId, sourceName, role: 'DmeStandardRoot', labels: ['ForgedNode', 'StandardBase', 'DmeStandardRoot'], name: sourceName });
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
			embeddingModelVersion: sampleFacts.embeddingModelVersion,
			embeddingEncoding: 'base64',
			embeddingDtype: 'float32',
			embeddingByteOrder: 'little-endian',
			embeddingDims: sampleFacts.embeddingDims,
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

const makeStandardBlock = () =>
	makeBaseBlock({
		standardKey: 'toysource',
		sourceName: 'ToySource',
		elementList: elementRowList.map((row) => ({ ...row, role: 'DmeProperty', labels: ['ForgedNode', 'StandardBase', 'ToyProperty'] })),
	});

const makeHubBlock = () =>
	makeBaseBlock({
		standardKey: 'toytarget',
		sourceName: sampleFacts.hubName,
		elementList: [{ stableId: 'toytarget:door', role: 'DmeProperty', labels: ['ForgedNode', 'StandardBase'], name: 'door' }],
		hubNodeList: [
			makeNode({ stableId: 'toytarget:hub', sourceName: sampleFacts.hubName, role: 'HubDefinition', labels: ['ForgedNode', 'StandardBase', 'HubDefinition'], hubName: sampleFacts.hubName }),
			...cardRowList.map((row) =>
				makeNode({
					...row,
					...domainFacts,
					hubName: sampleFacts.hubName,
					hubVersion: sampleFacts.hubVersion,
					propertyName: row.name,
					sourceName: sampleFacts.hubName,
					role: 'HubReference',
					labels: ['ForgedNode', 'StandardBase', 'HubReference'],
					referenceTier: 'property',
				}),
			),
		],
	});

// --------------------------------------------------
// FORGE, BRIDGE, SAVE THE MANIFEST, PUBLISH

const makeSyntheticSample = ({ addressFilePath, agentsFromFilePath }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) =>
		makeEmptyAddressFile({ addressFilePath, agentsFromFilePath, agentIriList: [publishingRules.publisherAgentIri] }, (err) => next(err, args)),
	);

	taskList.push((args, next) => makeTestStores((testStores) => next('', { ...args, ...testStores })));

	taskList.push((args, next) =>
		openPluginCaller({ extraPluginFolderList: sampleFacts.extraPluginFolderList }, (err, pluginCaller) => next(err, { ...args, ...pluginCaller })),
	);

	taskList.push((args, next) => {
		const standardBlock = makeStandardBlock();
		const hubBlock = makeHubBlock();
		const forgeResult = { blockList: [standardBlock, hubBlock], vectorList: [...elementRowList, ...cardRowList].map(makeVector), producedBy: moduleName };
		args.stores.saveForgeResult(forgeResult, (err) => next(err, { ...args, standardBlock, hubBlock }));
	});

	taskList.push((args, next) => {
		const bridge = makeBridge({
			stores: args.stores,
			callPlugin: args.callPlugin,
			spendGuard: makeSpendGuard({ spendLimit: 0 }),
			settings: { plugins: { extraPluginFolderList: sampleFacts.extraPluginFolderList } },
		});
		const request = {
			sourceKey: 'toysource',
			targetKey: 'toytarget',
			baseBlockRefIdByStandardKey: { toysource: args.standardBlock.schemaBlockRefId, toytarget: args.hubBlock.schemaBlockRefId },
			preferredBlockRefIdList: [],
			recipeName: moduleName,
		};
		bridge.run(request, (err, { pairingReportList } = {}) => next(err, { ...args, pairingReportList }));
	});

	taskList.push((args, next) => {
		const bridgeBlockRefIdList = args.pairingReportList.map(({ schemaBlockRefId }) => schemaBlockRefId).filter(Boolean);
		if (bridgeBlockRefIdList.length !== args.pairingReportList.length) {
			next(`a pairing made no block: ${JSON.stringify(args.pairingReportList)}`, args);
			return;
		}
		const memberRefIdList = [args.standardBlock.schemaBlockRefId, args.hubBlock.schemaBlockRefId, ...bridgeBlockRefIdList];
		const memberList = memberRefIdList.map((schemaBlockRefId, position) => ({
			schemaBlockRefId,
			position,
			description: `synthetic sample member ${position}`,
			producedByRecipeName: moduleName,
		}));
		const manifest = {
			name: 'syntheticHubSample',
			description: 'A made-up hub and a made-up standard judged to it: the synthetic sample address file',
			recipeName: moduleName,
			recipeHash: createHash('sha256').update(memberRefIdList.join(',')).digest('hex'),
			memberList,
		};
		args.stores.saveManifest(manifest, (err, { manifestId } = {}) => next(err, { ...args, manifestId }));
	});

	taskList.push((args, next) => {
		const publishing = makePublishing({ stores: args.stores, settings: { stores: { publishedAddressFilePath: addressFilePath } } });
		const request = { actionName: 'publishManifest', manifestId: args.manifestId, publicLabel: sampleFacts.publicLabel, registrationStatus: sampleFacts.registrationStatus };
		publishing.run(request, (err, published) => next(err, { ...args, published }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (args && args.stores) {
			args.stores.close();
		}
		// databaseFilePath is the working database the sample was made from, in a folder that goes when the process ends.
		callback(err ? `${moduleName}: ${err}` : '', err ? undefined : { pairingReportList: args.pairingReportList, published: args.published, databaseFilePath: args.databaseFilePath });
	});
};

module.exports = { makeSyntheticSample };

if (require.main === module) {
	process.global = { xLog: { status: () => {}, result: () => {}, error: (text) => console.error(text) } };
	const { values } = commandLineParser.getParameters();
	const [addressFilePath] = values.addressFilePath || [];
	const [agentsFromFilePath] = values.agentsFromFilePath || [];
	if (!addressFilePath || !agentsFromFilePath) {
		console.error(`${moduleName}: give --addressFilePath and --agentsFromFilePath`);
		process.exitCode = 1;
	} else {
		makeSyntheticSample({ addressFilePath, agentsFromFilePath }, (err, result) => {
			if (err) {
				console.error(err);
				process.exitCode = 1;
				return;
			}
			console.log(JSON.stringify(result, null, 2));
		});
	}
}
