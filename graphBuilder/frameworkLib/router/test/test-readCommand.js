'use strict';

const { Readable } = require('stream');

const { runAtMost } = require('../../runAtMost');
const { readCommand, helpText } = require('../lib/readCommand');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

// A request as it is typed, the same as JSON, and the command. The last three are the help page's examples.
const commandTable = [
	[
		'-manifest --schemaBlockList=aaaa1111,bbbb2222 -additive',
		{ switches: { manifest: true, additive: true }, values: { schemaBlockList: ['aaaa1111,bbbb2222'] } },
		{ commandName: 'makeFromBlocks', schemaBlockList: ['aaaa1111', 'bbbb2222'], additive: true, replay: false },
	],
	[
		'-replay --manifestId=f7532ad5',
		{ switches: { replay: true }, values: { manifestId: ['f7532ad5'] } },
		{ commandName: 'replay', manifestId: 'f7532ad5' },
	],
	[
		'-promote --graphName=A --newGraphName=B --replacesGraphName=none --leftOutList=x,y',
		{
			switches: { promote: true },
			values: { graphName: ['A'], newGraphName: ['B'], replacesGraphName: ['none'], leftOutList: ['x', 'y'] },
		},
		{ commandName: 'promote', graphName: 'A', newGraphName: 'B', replacesGraphName: 'none', leftOutList: ['x', 'y'] },
	],
	[
		'-tearDownGraph --graphName=DEV_a',
		{ switches: { tearDownGraph: true }, values: { graphName: ['DEV_a'] } },
		{ commandName: 'tearDown', graphName: 'DEV_a' },
	],
	['-list', { switches: { list: true } }, { commandName: 'list' }],
	[
		'-list --manifestId=f7532ad5',
		{ switches: { list: true }, values: { manifestId: ['f7532ad5'] } },
		{ commandName: 'list', manifestId: 'f7532ad5' },
	],
	[
		'-deleteManifest --manifestId=f7532ad5',
		{ switches: { deleteManifest: true }, values: { manifestId: ['f7532ad5'] } },
		{ commandName: 'deleteManifest', manifestId: 'f7532ad5' },
	],
	[
		'recipes/a.json -replay --spendLimit=2',
		{ switches: { replay: true }, values: { spendLimit: ['2'] }, fileList: ['recipes/a.json'] },
		{ commandName: 'makeFromRecipe', recipePath: 'recipes/a.json', replay: true, spendLimit: 2 },
	],
	[
		'-manifest --manifestId=f7532ad5 --schemaBlockList=a1b2c3d4 -replay',
		{
			switches: { manifest: true, replay: true, additive: false },
			values: { manifestId: ['f7532ad5'], schemaBlockList: ['a1b2c3d4'] },
		},
		{
			commandName: 'makeFromBlocks',
			manifestId: 'f7532ad5',
			schemaBlockList: ['a1b2c3d4'],
			additive: false,
			replay: true,
		},
	],
	[
		'-promote --graphName=DEV_a --newGraphName=DEMO_a',
		{ switches: { promote: true }, values: { graphName: ['DEV_a'], newGraphName: ['DEMO_a'] } },
		{ commandName: 'promote', graphName: 'DEV_a', newGraphName: 'DEMO_a' },
	],
	[
		'-publishLayer --layerName=rater-1 --versionTag=r1 --sssomFile=a.tsv --layerDeclarationFile=d.json -dryRun',
		{ switches: { publishLayer: true, dryRun: true }, values: { layerName: ['rater-1'], versionTag: ['r1'], sssomFile: ['a.tsv'], layerDeclarationFile: ['d.json'] } },
		{ commandName: 'publishLayer', layerName: 'rater-1', versionTag: 'r1', sssomFile: 'a.tsv', layerDeclarationFile: 'd.json', dryRun: true },
	],
];

const refusalTable = [
	['-replay', '-replay needs --manifestId'],
	['-promote --graphName=A --newGraphName=B -additive', "-additive doesn't go with -promote"],
	['a.json --spendLimt=2', 'there is no value --spendLimt'],
	['a.json -repaly', 'there is no switch -repaly'],
	['a.json b.json', "b.json doesn't go with a recipe"],
	['a.json --spendLimit=two', '--spendLimit needs a number of dollars'],
	['a.json --spendLimit=-1', '--spendLimit needs a number of dollars'],
	['a.json --spendLimit', '--spendLimit needs a number of dollars'],
	['-manifest --schemaBlockList=,', '--schemaBlockList needs one or more'],
	['-list -deleteManifest --manifestId=a', "-deleteManifest doesn't go with -list"],
	['a.json -list', "-list doesn't go with a recipe"],
	['--list', 'there is no value --list. It is a switch, with one hyphen: -list'],
	['-manifest --manifest=f7532ad5', 'there is no value --manifest. Did you mean --manifestId'],
	['-manifestId=f7532ad5', 'there is no switch -manifestId. It is a value, with two hyphens: --manifestId='],
	['a.json -repaly', 'Did you mean -replay'],
	['a.json --spendLimt=2', 'Did you mean --spendLimit'],
	['-xyz', 'there is no switch -xyz'],
	['--manifestId=f7532ad5', 'neither a recipe nor a command was given'],
];

const jsonRefusalTable = [
	['{ "switches": { "list": true }, "values": { "manifestId": ["a", "b"] } }', '--manifestId needs one value'],
	['', 'nothing was asked'],
	['{ "switches": ', "standard input isn't JSON"],
	['[]', 'must have the form'],
	['{ "replay": true }', 'must have the form'],
	['{ "values": { "spendLimit": 2 }, "fileList": ["a.json"] }', '--spendLimit needs a number of dollars'],
];

// --------------------------------------------------
// ASKING

const askTyped = (typedText, callback) => {
	const argumentList = typedText.split(' ');
	process.argv = [...process.argv.slice(0, 2), ...argumentList];
	readCommand({ argumentCount: argumentList.length, inputStream: undefined }, callback);
};
const askJson = (jsonText, callback) => {
	readCommand({ argumentCount: 0, inputStream: Readable.from(Buffer.from(jsonText)) }, callback);
};

const withoutTools = ({ toolNameList, ...command }) => command;

const tryCommand = ([typedText, jsonRequest, expected], done) => {
	const expectedCommand = { spendLimit: 0, ...expected };
	askTyped(typedText, (err, { command, resultForm }) => {
		checkEqual(typedText, [err, withoutTools(command), resultForm], ['', expectedCommand, 'text']);
	});
	askJson(JSON.stringify(jsonRequest), (err, { command, resultForm }) => {
		checkEqual(`${typedText}, as JSON`, [err, withoutTools(command), resultForm], ['', expectedCommand, 'json']);
		done('');
	});
};

const tryRefusal = ([typedText, expectedPart], done) => {
	askTyped(typedText, (err) => {
		checkIncludes(typedText, err, expectedPart);
		checkEqual('only the mistake, and where the help is', err.endsWith('\ngraphBuilder -help shows how'), true);
		done('');
	});
};

const tryJsonRefusal = ([jsonText, expectedPart], done) => {
	askJson(jsonText, (err) => {
		checkIncludes(`JSON: ${jsonText}`, err, expectedPart);
		done('');
	});
};

const itemList = [
	...commandTable.map((row) => (done) => tryCommand(row, done)),
	...refusalTable.map((row) => (done) => tryRefusal(row, done)),
	...jsonRefusalTable.map((row) => (done) => tryJsonRefusal(row, done)),
	(done) =>
		askTyped('-help', (err, { command }) => {
			checkEqual('-help', [err, command.commandName], ['', 'help']);
			done('');
		}),
];
runAtMost({ limit: 1, itemList, worker: (tryOne, done) => tryOne(done) }, finish);
