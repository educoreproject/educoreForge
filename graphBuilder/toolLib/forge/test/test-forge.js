'use strict';

// The whole tool, on a made-up standard with a real plugin caller and a new database. The answers are typed by hand.

process.global = { xLog: { status: () => {}, error: () => {} } };

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { openPluginCaller } = require('../../../frameworkLib/pluginCaller/pluginCaller');
const makeSpendGuard = require('../../../frameworkLib/spendGuard/spendGuard');
const { makeTestStores, countRows } = require('../../../frameworkLib/stores/test/makeTestStores');
const { readWholeBlock } = require('../../../frameworkLib/validators/lib/blockText/blockText');
const makeForgeTool = require('../forge');

const embedder = {
	url: 'https://example.org/embed',
	model: 'made-up',
	dimensions: 1024,
	textsPerCall: 2,
	dollarsPerMillionInputTokens: 1,
	apiKeyEnvironmentName: 'NO_SUCH_KEY',
};

// --------------------------------------------------
// THE STANDARD'S FOLDER, with a source the test writes

const extraFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'toyhouse-'));
process.on('exit', () => fs.rmSync(extraFolder, { recursive: true, force: true }));
const standardFolder = path.join(extraFolder, 'standardLib', 'toyhouse');
fs.cpSync(path.join(__dirname, 'parts', 'standardLib', 'toyhouse'), standardFolder, { recursive: true });

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const writeSnapshot = ({ folder, textByFileName, checkedTextByFileName = textByFileName }) => {
	const snapshotFolder = path.join(standardFolder, folder, 'sourceFiles', '01');
	fs.mkdirSync(snapshotFolder, { recursive: true });
	Object.entries(textByFileName).forEach(([fileName, text]) => fs.writeFileSync(path.join(snapshotFolder, fileName), text));
	const checksumText = Object.entries(checkedTextByFileName).map(([fileName, text]) => `${sha256(text)}  ${fileName}\n`).join('');
	fs.writeFileSync(path.join(snapshotFolder, 'SHA256SUMS'), checksumText);
};

const house = {
	version: '2.0',
	nodeList: [
		{ role: 'DmeClass', perStandardLabel: 'ToyClass', stableId: 'toy:Door', name: 'Door', description: 'A way in', structural: { parentId: 'toy:root', path: 'Door' } },
		{ role: 'DmeProperty', perStandardLabel: 'ToyProperty', stableId: 'toy:Door.colour', name: 'Colour', structural: { parentId: 'toy:Door', path: 'Door.Colour', owningName: 'Door' } },
		{ role: 'DmeClass', perStandardLabel: 'ToyClass', stableId: 'toy:Roof', name: 'Roof', structural: { parentId: 'toy:root', path: 'Roof' } },
	],
	edgeList: [
		{ edgeType: 'HAS_CLASS', fromStableId: 'toy:root', toStableId: 'toy:Door' },
		{ edgeType: 'HAS_CLASS', fromStableId: 'toy:root', toStableId: 'toy:Roof' },
		{ edgeType: 'HAS_PROPERTY', fromStableId: 'toy:Door', toStableId: 'toy:Door.colour' },
	],
};
const withNode = (changes) => ({ ...house, nodeList: house.nodeList.map((node) => (node.stableId === 'toy:Roof' ? { ...node, ...changes } : node)) });
const locationText = ['publishedVersion: 1.2', 'publishedVersionEvidence: none', 'upstreamUrl: https://example.org/', 'upstreamCommit: abc', 'licence: free'].join('\n');
const writeHouse = (changedHouse) => writeSnapshot({ folder: '', textByFileName: { 'house.json': JSON.stringify(changedHouse), standardSourceLocation: 'publishedVersion: 2.0\n' } });
const notesFiles = { 'notes.json': '"Opening"', standardSourceLocation: locationText };
const writeNotes = (changes = {}) => writeSnapshot({ folder: path.join('layers', 'notes'), textByFileName: notesFiles, ...changes });

// The texts of a search, and those of the names alone
const searchTextList = ['Toy House 1 (ToyHouse) | ToyHouse', 'ToyHouse | ToyHouse | Door', 'Door | Colour', 'ToyHouse | ToyHouse | Roof'];
const sourceTextList = [...searchTextList, 'Door', 'Colour', 'Roof'];

// --------------------------------------------------
// WHAT A RUN LEFT

const textNode = (text) => `toy:root/embedText/${sha256(text)}`;
const countEverything = (databaseFilePath) =>
	['blocks', 'vectors', 'vectorCacheEntries'].map((tableName) => countRows({ databaseFilePath, tableName }));

const openBlock = ({ stores, schemaBlockRefId }, callback) => {
	stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
		callback(err, err ? undefined : readWholeBlock({ blockRow }));
	});
};
const listNodes = ({ nodeByStableId }) => [...nodeByStableId.values()].map(({ stableId, role }) => `${stableId} ${role}`).sort();
const listEdges = ({ edgeList }) => edgeList.map(({ fromStableId, edgeType, toStableId }) => `${fromStableId} ${edgeType} ${toStableId}`).sort();

const taskList = new taskListPlus();

taskList.push((args, next) => makeTestStores((testStores) => next('', { ...args, ...testStores })));

taskList.push((args, next) => {
	const extraPluginFolderList = [extraFolder];
	writeHouse(house);
	writeNotes();
	openPluginCaller({ extraPluginFolderList }, (err, pluginCaller) => {
		const settings = { embedder, plugins: { extraPluginFolderList } };
		const run = (callback) => {
			const tool = makeForgeTool({ ...args, ...pluginCaller, settings, spendGuard: makeSpendGuard({ spendLimit: 0 }) });
			tool.run({ standardKey: 'toyhouse', recipeName: 'test' }, callback);
		};
		next(err, { ...args, run });
	});
});

// --------------------------------------------------
// NO MONEY FOR A NEW TEXT: nothing is saved

taskList.push((args, next) => {
	args.run((err) => {
		checkIncludes('seven texts have no vector', err, '7 texts have no saved vector');
		checkIncludes('which they are', err, "'Door | Colour'");
		checkEqual('nothing is saved', countEverything(args.databaseFilePath), [0, 0, 0]);
		next('', args);
	});
});

// Whatever can go wrong for nothing is found before the vectors are looked for.
const earlierFaultList = [
	['a layer with a changed file', () => writeNotes({ checkedTextByFileName: { 'notes.json': '' } }), 'notes: checkSnapshot'],
	['a block that the validator refuses', () => writeNotes({ textByFileName: { ...notesFiles, 'notes.json': '["a", 1]' } }), 'name mixes types'],
];
earlierFaultList.forEach(([what, writeFault, expectedText]) => {
	taskList.push((args, next) => {
		writeFault();
		args.run((err) => {
			checkIncludes(what, err, expectedText);
			writeHouse(house);
			writeNotes();
			next('', args);
		});
	});
});

// --------------------------------------------------
// ALL IS RIGHT

taskList.push((args, next) => {
	const vectorBuffer = Buffer.from(new Float32Array(embedder.dimensions).fill(0.5).buffer);
	const entryList = sourceTextList.map((sourceText) => ({ sourceText, vectorBuffer }));
	const paidCall = {
		callKind: 'embedding',
		provider: 'test',
		model: embedder.model,
		inputTokens: 0,
		outputTokens: 0,
		dollars: 0,
		outcome: 'saved',
		requestHash: null,
		itemCount: 7,
		refusedText: null,
		recipeName: 'test',
	};
	const request = { embeddingModelVersion: embedder.model, embeddingDims: embedder.dimensions, entryList, paidCall };
	args.stores.saveEmbeddingBatch(request, (err) => next(err, args));
});

taskList.push((args, next) => args.run((err, made) => next(err, { ...args, made })));

taskList.push((args, next) => {
	const { report, baseBlockRefId, layerBlockRefIdList } = args.made;
	checkEqual(
		'the report',
		[report.version, report.versionSource, report.nodeCount, report.edgeCount, report.savedVectorCount, report.boughtVectorCount, report.dollars, layerBlockRefIdList.length],
		['2.0', 'spec', 7, 6, 7, 0, 0, 1]
	);
	checkEqual('what is saved', countEverything(args.databaseFilePath), [2, 7, 7]);
	openBlock({ ...args, schemaBlockRefId: baseBlockRefId }, (err, baseBlock) => next(err, { ...args, baseBlock }));
});

taskList.push((args, next) => {
	const { baseBlock, made } = args;
	checkEqual('its name', baseBlock.subject, 'toyhouse@2_0_base');
	checkEqual('its nodes', listNodes(baseBlock), [
		'toy:Door DmeClass',
		'toy:Door.colour DmeProperty',
		'toy:Roof DmeClass',
		'toy:root DmeStandardRoot',
		...['Door', 'Colour', 'Roof'].map((text) => `${textNode(text)} DmeEmbedText`).sort(),
	]);
	checkEqual('its edges', listEdges(baseBlock), [
		'toy:Door HAS_PROPERTY toy:Door.colour',
		'toy:root HAS_CLASS toy:Door',
		'toy:root HAS_CLASS toy:Roof',
		...[`${textNode('Door')} EMBEDS_TEXT_OF toy:Door`, `${textNode('Colour')} EMBEDS_TEXT_OF toy:Door.colour`, `${textNode('Roof')} EMBEDS_TEXT_OF toy:Roof`].sort(),
	]);
	checkEqual('a node', baseBlock.nodeByStableId.get('toy:Door.colour').propertyByName, {
		crossRefs: '[]',
		depth: 2,
		name: 'Colour',
		parentId: 'toy:Door',
		path: 'Door.Colour',
		searchText: 'Door | Colour',
		toyId: 'toy:Door.colour',
	});
	openBlock({ ...args, schemaBlockRefId: made.layerBlockRefIdList[0] }, (err, layerBlock) => next(err, { ...args, layerBlock }));
});

taskList.push((args, next) => {
	const { layerBlock, made } = args;
	const layerRoot = 'https://example.org/layer/notes/1_2/';
	checkEqual("the layer's name", layerBlock.subject, 'toyhouse@2_0_layer_notes@1_2');
	checkEqual('the block it is made on', layerBlock.requiredSchemaBlockRefIdList, [made.baseBlockRefId]);
	checkEqual("the layer's edges", listEdges(layerBlock), [
		`${layerRoot} DECLARES_CONCEPT ${layerRoot}concept/Opening`,
		`toy:Door HAS_PRIMARY_CONCEPT ${layerRoot}concept/Opening`,
		`toy:root HAS_LAYER ${layerRoot}`,
	]);
	checkEqual("the layer's node", layerBlock.nodeByStableId.get(`${layerRoot}concept/Opening`).labels, ['ForgedNode', 'StandardLayer', 'ToyConcept', 'ToyNotesLayer']);
	checkEqual("the layer's root", layerBlock.nodeByStableId.get(layerRoot).propertyByName, {
		conceptCount: 1,
		description: "Notes on the Toy House, layer 'notes' version 1.2 of ToyHouse: a separately published companion of the standard, carried beside it and never written onto it.",
		layerKey: 'notes',
		layerVersion: '1.2',
		name: 'Notes on the Toy House',
		publishedVersionEvidence: 'none',
		snapshotKey: '01',
		sourceCommit: 'abc',
		sourceFileChecksumText: JSON.stringify({ 'notes.json': sha256('"Opening"') }),
		sourceFiles: ['notes.json'],
		sourceLicence: 'free',
		sourceUrl: 'https://example.org/',
		toyId: layerRoot,
	});
	next('', args);
});

taskList.push((args, next) => {
	args.run((err, again) => {
		checkEqual('a second run makes the same', [err, again.baseBlockRefId, again.alreadySavedList], ['', args.made.baseBlockRefId, [args.made.baseBlockRefId, ...args.made.layerBlockRefIdList]]);
		checkEqual('and adds nothing', countEverything(args.databaseFilePath), [2, 7, 7]);
		next('', args);
	});
});

// --------------------------------------------------
// FILES THAT NOBODY CHECKED: they are named, and the run goes on

taskList.push((args, next) => {
	const withExtra = (textByFileName) => ({ ...textByFileName, 'README_PROVENANCE.md': 'ours', 'stray.txt': 'whose?' });
	const houseFiles = { 'house.json': JSON.stringify(house), standardSourceLocation: 'publishedVersion: 2.0\n' };
	const inside = path.join(standardFolder, 'sourceFiles', '01', 'inside');
	writeSnapshot({ folder: '', textByFileName: withExtra(houseFiles), checkedTextByFileName: houseFiles });
	writeNotes({ textByFileName: withExtra(notesFiles), checkedTextByFileName: notesFiles });
	fs.mkdirSync(inside);
	['SHA256SUMS', 'other.txt'].forEach((fileName) => fs.writeFileSync(path.join(inside, fileName), ''));
	args.run((err, { report, baseBlockRefId } = {}) => {
		const shownList = report.warningList.map((warning) => path.relative(standardFolder, warning));
		checkEqual('files that are not listed', shownList, [
			"sourceFiles/01: stray.txt isn't listed in SHA256SUMS",
			"layers/notes/sourceFiles/01: stray.txt isn't listed in SHA256SUMS",
		]);
		checkEqual('they change nothing', [err, baseBlockRefId], ['', args.made.baseBlockRefId]);
		next('', args);
	});
});

// --------------------------------------------------
// ONE FAULT AT A TIME: each is named, and nothing is added

const faultCaseList = [
	['two nodes with one ID', () => writeHouse(withNode({ stableId: 'toy:Door' })), 'toy:Door'],
	['an edge to nothing', () => writeHouse({ ...house, edgeList: [...house.edgeList, { edgeType: 'HAS_CLASS', fromStableId: 'toy:root', toStableId: 'toy:Cellar' }] }), 'toy:Cellar'],
	['no version', () => writeSnapshot({ folder: '', textByFileName: { 'house.json': JSON.stringify({ ...house, version: null }), standardSourceLocation: '' } }), 'neither the source nor standardSourceLocation states a version'],
	['a changed file', () => writeSnapshot({ folder: '', textByFileName: { 'house.json': '{}' }, checkedTextByFileName: { 'house.json': '{ }' } }), "house.json isn't the file its checksum was taken of"],
	['a changed file of a layer', () => writeNotes({ checkedTextByFileName: { 'notes.json': '' } }), "notes: checkSnapshot"],
	['a layer without its licence', () => writeNotes({ textByFileName: { ...notesFiles, standardSourceLocation: locationText.replace('licence', 'other') } }), 'notes: its standardSourceLocation has no licence'],
];
faultCaseList.forEach(([what, writeFault, expectedText]) => {
	taskList.push((args, next) => {
		writeHouse(house);
		writeNotes();
		writeFault();
		args.run((err) => {
			checkIncludes(what, err, expectedText);
			checkEqual(`${what}: nothing is added`, countEverything(args.databaseFilePath), [2, 7, 7]);
			next('', args);
		});
	});
});

pipeRunner(taskList.getList(), {}, finish);
