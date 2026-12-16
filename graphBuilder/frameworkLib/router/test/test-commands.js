'use strict';

// Each command with tools that only note what they were asked.

const fs = require('fs');
const os = require('os');
const path = require('path');

process.global = { xLog: { status: () => {}, error: () => {} } };

const { runAtMost } = require('../../runAtMost');
const { makeStandIns } = require('../../../test/parts/standInTools');
const { blockList } = require('../../../devTools/gold/goldAnswerKey.json');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const goldManifest = { manifestId: 'whole f7532ad5', name: 'theGold', memberList: blockList };
const programFolder = path.join(__dirname, '../../..');
// the program's own recipes, and those only a test has
const recipePathOf = (recipeName) =>
	['recipes', 'test/samples/recipes']
		.map((folderName) => path.join(programFolder, folderName, `${recipeName}.json`))
		.find((filePath) => fs.existsSync(filePath));

const programRecipeNameList = fs
	.readdirSync(path.join(programFolder, 'recipes'))
	.map((fileName) => path.basename(fileName, '.json'));

// Each part of the test: [a run, what to check of { err, result, noteList }]
const partList = [];
const runCommand = (run, check) => partList.push([run, check]);

const runPart = ([run, check], done) => {
	const { commandName, command, answerByToolName, manifest = goldManifest, plugins = {}, stores } = run;
	const { noteList, ...standIns } = makeStandIns({ manifest, answerByToolName });
	require(`../lib/commands/${commandName}`)({ ...standIns, ...plugins, ...(stores && { stores }) })(command, (err, result) => {
		check({ err, result, noteList });
		done('');
	});
};

// --------------------------------------------------
// THE SAMPLE RECIPES

const readSample = (recipeName) => JSON.parse(fs.readFileSync(recipePathOf(recipeName), 'utf8'));

// plugins that know every standard of the gold, and list two bridges from each to each
const goldBaseList = blockList.filter(({ blockType }) => blockType === 'standardBase');
const standardKeyList = goldBaseList.map(({ subject }) => subject.split('@')[0]);
const pluginsFor = ({ recipe }) => ({
	listPlugins: () => standardKeyList,
	callPlugin: ({ pluginName }, callback) =>
		callback('', {
			pairingList: recipe.bridgeList
				.filter(({ source }) => source === pluginName)
				.flatMap(({ target }) => [
					{ pairingName: 'withLinks', matchBasis: 'derived', targetStandardKey: target },
					{ pairingName: 'withoutLinks', matchBasis: 'derived', targetStandardKey: target },
				]),
		}),
});

const dockerNote = ['replay', { actionName: 'listGraphs' }];
const noDocker = ({ actionName }) => actionName === 'listGraphs' && 'no daemon';

const goldBaseIdOf = (standardKey) =>
	goldBaseList.find(({ subject }) => subject.startsWith(`${standardKey}@`)).schemaBlockRefId;

const runRecipe = ({ recipe, recipePath, ...others }, check) =>
	runCommand(
		{
			commandName: 'makeFromRecipe',
			command: { recipePath, replay: true },
			plugins: pluginsFor({ recipe }),
			...others,
		},
		check,
	);

[...programRecipeNameList, 'caseRefresh'].forEach((recipeName) => {
	const recipe = readSample(recipeName);
	const { standardList, bridgeList, startFromManifestId } = recipe;

	const baseIdOf = (standardKey) =>
		standardList.includes(standardKey) ? `new base of ${standardKey}` : goldBaseIdOf(standardKey);
	const preferredBlockRefIdList = startFromManifestId
		? blockList.filter(({ blockType }) => blockType === 'relationship').map(({ schemaBlockRefId }) => schemaBlockRefId)
		: [];
	const workNoteList = [
		...standardList.map((standardKey) => ['forge', { standardKey, recipeName }]),
		...bridgeList.map(({ source, target }) => [
			'bridge',
			{
				sourceKey: source,
				targetKey: target,
				baseBlockRefIdByStandardKey: { [source]: baseIdOf(source), [target]: baseIdOf(target) },
				preferredBlockRefIdList,
				recipeName,
			},
		]),
	];
	const madeIdList = [
		...standardList.flatMap((standardKey) => [`new base of ${standardKey}`, `new layer of ${standardKey}`]),
		...bridgeList.map(({ source, target }) => `new ${source} to ${target}`),
	];

	const checkRun = ({ err, result, noteList }) => {
		checkEqual(`${recipeName}: no error`, err, '');
		checkEqual(`${recipeName}: Docker, forge, then bridge`, noteList.slice(0, -2), [dockerNote, ...workNoteList]);

		const [[editorName, editorRequest], replayNote] = noteList.slice(-2);
		checkEqual(`${recipeName}: then the manifest`, [editorName, editorRequest.actionName, editorRequest.schemaBlockRefIdList], [
			'manifestEditor',
			'makeManifest',
			madeIdList,
		]);
		checkEqual(
			`${recipeName}: the manifest it starts from`,
			editorRequest.startFromManifestId,
			startFromManifestId && `whole ${startFromManifestId}`,
		);
		checkEqual(`${recipeName}: then the graph`, replayNote, ['replay', { actionName: 'replay', manifestId: 'new manifest' }]);
		checkEqual(
			`${recipeName}: what the result lists`,
			[result.standardList.length, result.layerList.length, result.pairingList.length, result.graph.graphName],
			[standardList.length, standardList.length, bridgeList.length * 2, 'DEV_new'],
		);
	};
	runRecipe({ recipe, recipePath: recipePathOf(recipeName) }, checkRun);
});

// --------------------------------------------------
// WHAT ONE RESULT AND ITS SENTENCES SAY

const refreshRecipe = readSample('caseRefresh');
const refreshPath = recipePathOf('caseRefresh');
const [forgedKey] = refreshRecipe.standardList;
const [{ target: firstTarget }] = refreshRecipe.bridgeList;

runRecipe({ recipe: refreshRecipe, recipePath: refreshPath }, ({ result, noteList }) => {
	checkEqual('a standard, as made', result.standardList[0], {
		schemaBlockRefId: `new base of ${forgedKey}`,
		alreadySaved: true,
		standardKey: forgedKey,
		nodeCount: 5,
		edgeCount: 4,
	});
	checkEqual('a pairing without links', result.pairingList[1], {
		source: forgedKey,
		target: firstTarget,
		pairingName: 'withoutLinks',
		schemaBlockRefId: null,
		edgeCount: 0,
	});
	const sentences = noteList.at(-2)[1].memberDescriptionByRefId;
	checkEqual('the sentences', [0, 1, 2].map((index) => Object.values(sentences)[index]), [
		`standardBase schema block for <new base of ${forgedKey}>, forged by recipe 'caseRefresh'`,
		`layer schema block for <new layer of ${forgedKey}> (layer 'extra' version 1.0 of ${forgedKey}), forged by recipe 'caseRefresh'`,
		`relationship schema block for <new ${forgedKey} to ${firstTarget}>, bridged by bridge 'withLinks' from recipe 'caseRefresh'`,
	]);
});

// --------------------------------------------------
// RECIPES THAT CAN'T BE MADE: NO TOOL IS CALLED

const checkRefused = ({ what, expectedPart, ...run }) => {
	runRecipe({ recipe: refreshRecipe, recipePath: refreshPath, ...run }, ({ err, noteList }) => {
		checkIncludes(what, err, expectedPart);
		checkEqual(`${what}: nothing was started`, noteList, []);
	});
};
const goodPlugins = pluginsFor({ recipe: refreshRecipe });

checkRefused({
	what: 'a target that is nowhere',
	manifest: { ...goldManifest, memberList: [] },
	expectedPart: `${firstTarget} is bridged, and is neither in standardList nor in the starting manifest`,
});
checkRefused({
	what: 'a standard that is not there',
	plugins: { ...goodPlugins, listPlugins: () => ['another'] },
	expectedPart: `there is no standard ${forgedKey}. There are: another`,
});
checkRefused({
	what: 'a pair the source does not list',
	plugins: { ...goodPlugins, callPlugin: (request, callback) => callback('', { pairingList: [] }) },
	expectedPart: `${forgedKey} lists no bridge to ${firstTarget}`,
});

// --------------------------------------------------
// A RECIPE THAT NAMES ANOTHER JUDGE

const otherJudge = { judgeName: 'owl', discriminator: 'owl' };
const owlRecipe = { ...refreshRecipe, bridgeList: [{ ...refreshRecipe.bridgeList[0], ...otherJudge }] };
const owlPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'test-commands-')), 'owlRecipe.json');
fs.writeFileSync(owlPath, JSON.stringify({ ...owlRecipe, recipeName: 'owlRecipe' }));
const pluginsWithJudges = (judgeNameList) => ({
	...pluginsFor({ recipe: owlRecipe }),
	listPlugins: ({ pluginKind }) => (pluginKind === 'judge' ? judgeNameList : standardKeyList),
});
checkRefused({
	what: 'a judge that is not there',
	recipePath: owlPath,
	plugins: pluginsWithJudges(['crow']),
	expectedPart: 'there is no judge owl. There are: crow',
});
const owlRun = {
	recipe: owlRecipe,
	recipePath: owlPath,
	plugins: pluginsWithJudges(['owl']),
	answerByToolName: {
		bridge: () => ({ pairingReportList: [{ pairingName: 'withLinks~owl', schemaBlockRefId: 'new owl', edgeCount: 3 }] }),
	},
};
runRecipe(owlRun, ({ err, result, noteList }) => {
	checkEqual('a judge that is there', [err, result?.pairingList[0].pairingName], ['', 'withLinks~owl']);
	const [, request] = noteList.find(([toolName]) => toolName === 'bridge');
	checkEqual('the bridge is told', [request.judgeName, request.discriminator], ['owl', 'owl']);
});

checkRefused({ what: 'no such file', recipePath: '/nowhere.json', expectedPart: 'reading /nowhere.json' });

const toolNamesIn = (noteList) => noteList.map(([toolName]) => toolName);
runRecipe(
	{
		recipe: refreshRecipe,
		recipePath: refreshPath,
		answerByToolName: { bridge: () => 'the bridge broke' },
	},
	({ err, noteList }) =>
		checkEqual('a failed step stops the run', [err, toolNamesIn(noteList)], ['the bridge broke', ['replay', 'forge', 'bridge']]),
);

// --------------------------------------------------
// THE OTHER COMMANDS

const listOfBlocks = { schemaBlockList: ['aaaa1111', 'bbbb2222'], manifestId: 'f7532ad5', additive: true, replay: false };
runCommand({ commandName: 'makeFromBlocks', command: listOfBlocks }, ({ noteList, result }) => {
	const [[, { recipeHash, name, ...request }]] = noteList;
	checkEqual('a list of blocks', request, {
		actionName: 'makeManifest',
		description: 'Made from a list of 2 blocks, starting from theGold (whole f7)',
		recipeFileName: '',
		schemaBlockRefIdList: ['whole aaaa1111', 'whole bbbb2222'],
		startFromManifestId: 'whole f7532ad5',
		additive: true,
	});
	checkEqual('its name is the hash of the request', [name, recipeHash.length], [`manifest_${recipeHash.slice(0, 8)}`, 64]);
	checkEqual('no graph was asked for', [noteList.length, result.graph], [1, undefined]);
});

const manifestId = 'f7532ad5';
runCommand({ commandName: 'replay', command: { manifestId } }, ({ noteList }) =>
	checkEqual('replay', noteList, [dockerNote, ['replay', { actionName: 'replay', manifestId: 'whole f7532ad5' }]]),
);
runCommand({ commandName: 'deleteManifest', command: { manifestId } }, ({ result }) =>
	checkEqual('deleteManifest', result, { manifestId: 'whole f7532ad5', deleted: true }),
);
runCommand({ commandName: 'promote', command: { graphName: 'DEV_a', newGraphName: 'DEMO_a' } }, ({ noteList, result }) =>
	checkEqual(
		'promote',
		[toolNamesIn(noteList), result.graphName, result.newerBlockList],
		[['promotion', 'manifestEditor'], 'DEMO_a', ['a newer block']],
	),
);
runCommand({ commandName: 'tearDown', command: { graphName: 'DEV_a' } }, ({ result }) =>
	checkEqual('tearDown', result, { graphName: 'DEV_a', removed: true }),
);
runCommand(
	{
		commandName: 'tearDown',
		command: { graphName: 'GOLD_a' },
		answerByToolName: { promotion: () => ({ allowed: false, reason: 'it is gold' }) },
	},
	({ err, noteList }) =>
		checkEqual('a gold graph stays', [err, toolNamesIn(noteList)], [
			'GOLD_a may not be removed: it is gold',
			['promotion'],
		]),
);
runCommand(
	{ commandName: 'makeFromBlocks', command: { ...listOfBlocks, replay: true }, answerByToolName: { replay: ({ actionName }) => actionName === 'replay' && 'no memory' } },
	({ err }) =>
		checkEqual(
			'the manifest is saved, and the graph fails',
			err,
			'manifest new mani is saved. Making its graph: no memory. To try again: graphBuilder -replay --manifestId=new mani',
		),
);
runCommand({ commandName: 'list', command: {}, answerByToolName: { replay: () => 'no daemon' } }, ({ err, result }) =>
	checkEqual('list without Docker', [err, result], [
		'',
		{ blockList: [], manifestList: [], graphList: "Docker can't be reached: no daemon" },
	]),
);
runCommand({ commandName: 'list', command: { manifestId } }, ({ noteList }) =>
	checkEqual('list one manifest', noteList, [
		['manifestEditor', { actionName: 'showManifest', manifestId: 'whole f7532ad5' }],
	]),
);

// Docker is asked before any work, and a person hears what to do
[
	{ commandName: 'makeFromRecipe', command: { recipePath: refreshPath, replay: true }, plugins: goodPlugins },
	{ commandName: 'makeFromBlocks', command: { ...listOfBlocks, replay: true } },
	{ commandName: 'replay', command: { manifestId } },
].forEach((run) =>
	runCommand({ ...run, answerByToolName: { replay: noDocker } }, ({ err, noteList }) => {
		checkIncludes(`${run.commandName} without Docker`, err, "Docker doesn't answer. Start it and try again. It said: no daemon");
		checkEqual(`${run.commandName} without Docker: nothing was started`, noteList, [dockerNote]);
	}),
);

// a manifest's ID where a block's belongs, in capitals
runCommand(
	{
		commandName: 'makeFromBlocks',
		command: { ...listOfBlocks, schemaBlockList: ['AAAA1111'] },
		stores: { findId: ({ kind, shortId }, callback) => callback(kind === 'block' ? `there is no block ${shortId}` : '', 'found') },
	},
	({ err }) => checkEqual('the other kind of ID', err, 'there is no block aaaa1111. But there is a manifest'),
);

runAtMost({ limit: 1, itemList: partList, worker: runPart }, finish);
