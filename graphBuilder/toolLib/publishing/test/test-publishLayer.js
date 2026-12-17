'use strict';

// -publishLayer on an address file of its own: a made-up person's mapping set between two made-up standards
// and a made-up hub. sssom-py is stood in for by two small programs, one that passes every set and one that
// fails it. Every refusal is tried on a file that must stay as it was, byte for byte.

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../test/testKit');
const { makeEmptyAddressFile } = require('../../../frameworkLib/stores/stores');
const makePublishing = require('../publishing');
const rules = require('../publishingRules.json');

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const folder = fs.mkdtempSync(path.join(require('os').tmpdir(), 'publishLayer-'));
const addressFilePath = path.join(folder, 'addresses.sqlite');
const fileSha = () => sha256(fs.readFileSync(addressFilePath));

const passingProgram = path.join(folder, 'sssomPasses.sh');
const failingProgram = path.join(folder, 'sssomFails.sh');
const droppingProgram = path.join(folder, 'sssomDrops.sh');
// `sssom parse IN -o OUT` writes the set back; the passing one keeps every row, the dropping one loses the last and still exits 0
fs.writeFileSync(passingProgram, '#!/bin/sh\nif [ "$1" = parse ]; then cp "$2" "$4"; fi\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(droppingProgram, '#!/bin/sh\nif [ "$1" = parse ]; then sed \'$d\' "$2" > "$4"; echo "One mapping in the mapping set is not well-formed"; fi\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(failingProgram, '#!/bin/sh\necho "the set is wrong in a way sssom-py says"\nexit 1\n', { mode: 0o755 });

const personIri = 'https://w3id.org/EDUcore/agent/toyRater1';
const hubSourceIri = 'urn:educore:hub:HUBBY:';
const declaration = {
	layerKind: 'human',
	displayName: 'toy rater 1',
	layerAuthorAgentIri: personIri,
	standardList: [
		{ standardKey: 'widget', standardName: 'WIDGET', sourceIri: 'urn:educore:widget:' },
		{ standardKey: 'gadget', standardName: 'GADGET', sourceIri: 'urn:educore:gadget:' },
	],
	hubList: [{ hubKey: 'hubby', hubName: 'HUBBY', sourceIri: hubSourceIri }],
	newAgentList: [{ agentIri: personIri, agentKind: 'person', displayName: 'toy rater 1', note: 'pseudonymous' }],
};

// the widget rows come first, so a block list in the set's order and one in pair-key order differ
const setTextOf = ({ provider = personIri, setId = 'https://w3id.org/EDUcore/layer/toy-rater/r1', extraRow = '' } = {}) =>
	[
		`#mapping_set_id: "${setId}"`,
		`#mapping_provider: "${provider}"`,
		`#object_source: "${hubSourceIri}"`,
		'#object_source_version: "1"',
		'subject_id\tpredicate_id\tobject_id\tmapping_justification\tsubject_source\tsubject_source_version\tauthor_id',
		`widget:a\tskos:exactMatch\thubby:1\tsemapv:ManualMappingCuration\turn:educore:widget:\t2\t${personIri}`,
		`widget:b\tskos:mappingRelation\tsssom:NoTermFound\tsemapv:ManualMappingCuration\turn:educore:widget:\t2\t${personIri}`,
		`gadget:c\tskos:closeMatch\thubby:2\tsemapv:ManualMappingCuration\turn:educore:gadget:\t5\t${personIri}`,
		extraRow,
	]
		.filter((lineText) => lineText.length > 0)
		.join('\n') + '\n';

const writeFile = (fileName, text) => {
	const filePath = path.join(folder, fileName);
	fs.writeFileSync(filePath, text);
	return filePath;
};
const setFilePath = writeFile('toy.sssom.tsv', setTextOf());
const declarationFilePath = writeFile('declaration.json', JSON.stringify(declaration));
const publishingWith = (sssomProgram) => makePublishing({ stores: {}, settings: { stores: { publishedAddressFilePath: addressFilePath }, sssom: { sssomProgram } } });
const publishing = publishingWith(passingProgram);
const requestOf = (changes) => ({ actionName: 'publishLayer', layerName: 'toy-rater', versionTag: 'r1', sssomFilePath: setFilePath, layerDeclarationFilePath: declarationFilePath, ...changes });

const readAll = (statementText) => {
	const database = new Database(addressFilePath, { readonly: true });
	const rowList = database.prepare(statementText).all();
	database.close();
	return rowList;
};

const taskList = new taskListPlus();

taskList.push((args, next) => makeEmptyAddressFile({ addressFilePath }, (err) => next(err, args)));
taskList.push((args, next) => {
	const database = new Database(addressFilePath);
	database.prepare('INSERT INTO agents (agentIri, agentKind, displayName) VALUES (?, ?, ?)').run(rules.publisherAgentIri, 'organisation', 'the publisher');
	database.close();
	next('', { ...args, emptySha: fileSha() });
});

// --------------------------------------------------
// REFUSED, AND THE FILE UNCHANGED

const declarationWith = (changes) => writeFile(`declaration-${Object.keys(changes).join('-')}.json`, JSON.stringify({ ...declaration, ...changes }));
const refusalList = [
	['a layer name with a space', () => [publishing, requestOf({ layerName: 'toy rater' })], 'the layer name "toy rater" must match'],
	['a version tag that starts with a dot', () => [publishing, requestOf({ versionTag: '.r1' })], 'the version tag ".r1" must match'],
	['no sssom program in the settings', () => [publishingWith(undefined), requestOf({})], '[sssom] sssomProgram names no program'],
	['a set sssom-py fails', () => [publishingWith(failingProgram), requestOf({})], 'the set is wrong in a way sssom-py says'],
	['a set sssom-py reads with a row dropped, exiting 0', () => [publishingWith(droppingProgram), requestOf({})], 'sssom-py keeps 2 of the 3 rows'],
	['a set our parser cannot read', () => [publishing, requestOf({ sssomFilePath: writeFile('noId.tsv', setTextOf({ setId: 'abc' })) })], 'mapping_set_id "abc" is not an address'],
	['a new layer without a declaration', () => [publishing, requestOf({ layerDeclarationFilePath: undefined })], "the layer 'toy-rater' is not in the address file; its first version needs --layerDeclarationFile"],
	['a judge layer', () => [publishing, requestOf({ layerDeclarationFilePath: declarationWith({ layerKind: 'judge' }) })], 'a judge\'s versions are recorded by -publish'],
	['a declaration with a field it does not know', () => [publishing, requestOf({ layerDeclarationFilePath: declarationWith({ colour: 'red' }) })], 'the layer declaration has the field colour'],
	[
		'a person with an e-mail address',
		() => [publishing, requestOf({ layerDeclarationFilePath: declarationWith({ newAgentList: [{ ...declaration.newAgentList[0], note: 'write to rater@example.org' }] }) })],
		"new agent 0's note carries an e-mail address",
	],
	['an author nobody brings', () => [publishing, requestOf({ layerDeclarationFilePath: declarationWith({ newAgentList: [] }) })], `the agent ${personIri} is not in the address file`],
	['a set whose provider is not its author', () => [publishing, requestOf({ sssomFilePath: writeFile('otherProvider.tsv', setTextOf({ provider: 'https://example.org/someone' })) })], "#mapping_provider is \"https://example.org/someone\", not its author"],
	[
		'a row of a standard the layer does not list',
		() => [publishing, requestOf({ sssomFilePath: writeFile('unlisted.tsv', setTextOf({ extraRow: `doohickey:d\tskos:exactMatch\thubby:3\tsemapv:ManualMappingCuration\turn:educore:doohickey:\t1\t${personIri}` })) })],
		"row 4 (doohickey:d): subject_source urn:educore:doohickey: is not listed by layer 'toy-rater'",
	],
];
refusalList.forEach(([what, made, expected]) => {
	taskList.push((args, next) => {
		const [chosenPublishing, request] = made();
		chosenPublishing.run(request, (err) => {
			checkIncludes(`refused: ${what}`, err, expected);
			checkEqual(`refused, and the file unchanged: ${what}`, fileSha(), args.emptySha);
			next('', args);
		});
	});
});

taskList.push((args, next) => {
	publishing.run(requestOf({ dryRun: true }), (err, result = {}) => {
		checkEqual('a dry run publishes nothing', [err, result.dryRun, result.replacedLiveFile, fileSha()], ['', true, false, args.emptySha]);
		next('', args);
	});
});

// --------------------------------------------------
// PUBLISHED

taskList.push((args, next) => {
	publishing.run(requestOf({}), (err, result = {}) => {
		checkEqual(
			'published: one version of three rows in two pair blocks, its person and its addresses',
			[err, result.replacedLiveFile, result.layerName, result.versionTag, result.contentId, result.registrationStatus, result.memberCount, result.rowCount, result.newAgentCount, result.curatedAddressCount],
			['', true, 'toy-rater', 'r1', sha256(setTextOf()), 'Candidate', 2, 3, 1, 3],
		);
		next('', { ...args, publishedSha: fileSha() });
	});
});

taskList.push((args, next) => {
	const [versionRow] = readAll('SELECT * FROM layerVersions');
	const memberList = JSON.parse(versionRow.memberListJson);
	checkEqual(
		'the pair blocks are in pair-key order, not the set\'s order',
		memberList.map(({ pairKey }) => pairKey),
		['hubby@1::gadget@5::layer.toy-rater::curated', 'hubby@1::widget@2::layer.toy-rater::curated'],
	);
	const gadgetBlockText = `${setTextOf().split('\n').slice(0, 5).join('\n')}\n${setTextOf().split('\n')[7]}\n`;
	checkEqual('a pair block is the header, the column line and that pair\'s rows', memberList[0].decisionBlockHash, sha256(gadgetBlockText));
	checkEqual(
		'the version row',
		[versionRow.layerKind, versionRow.authorAgentIri, versionRow.submitterAgentIri, versionRow.contentIdBasis, versionRow.sssomPath, JSON.parse(versionRow.wholeSetBlockJson), JSON.parse(versionRow.standardListJson)],
		['human', personIri, personIri, 'frozenSetBytes', setFilePath, { pairKey: 'layerSet::toy-rater', decisionBlockHash: sha256(setTextOf()) }, declaration.standardList],
	);
	checkEqual(
		'three decision blocks: each pair, then the whole set',
		readAll('SELECT pairKey, producerKind FROM decisionSchemaBlocks ORDER BY rowid').map(({ pairKey, producerKind }) => `${pairKey} ${producerKind}`),
		[...memberList.map(({ pairKey }) => `${pairKey} curated`), 'layerSet::toy-rater curated'],
	);
	checkEqual(
		'its status at publication, by its author',
		readAll('SELECT statusChangeKind, registrationStatus, changedByAgentIri FROM layerStatusChanges'),
		[{ statusChangeKind: 'atPublication', registrationStatus: 'Candidate', changedByAgentIri: personIri }],
	);
	checkEqual(
		'its counts and completeness rows',
		[
			readAll('SELECT countScope, scopeName, rowCount, mappedCount, abstainedCount FROM derivedLayerVersionCounts ORDER BY rowid').map(Object.values),
			readAll("SELECT sourceKind, derivedRowCount FROM derivedIndexedSources WHERE sourceKind = 'layerVersion'").map(Object.values),
			readAll("SELECT sourceKind, derivedRowCount FROM derivedAssertionSources WHERE sourceKind = 'curatedVersion'").map(Object.values),
		],
		[
			[
				['hub', 'HUBBY', 3, 2, 1],
				['standard', 'gadget', 1, 1, 0],
				['standard', 'widget', 2, 1, 1],
			],
			[['layerVersion', 3]],
			[['curatedVersion', 3]],
		],
	);
	next('', args);
});

// --------------------------------------------------
// AGAIN

taskList.push((args, next) => {
	publishing.run(requestOf({ layerDeclarationFilePath: undefined }), (err, result = {}) => {
		checkEqual('the same bytes under the same tag are published already, and nothing is written', [err, result.alreadyPublished, result.replacedLiveFile, fileSha()], ['', true, false, args.publishedSha]);
		next('', args);
	});
});

const changedSetFilePath = writeFile('changed.sssom.tsv', setTextOf().replace('hubby:2', 'hubby:9'));
[
	['a declaration for a layer the file holds', requestOf({}), "the layer 'toy-rater' is in the address file already"],
	['the same tag with other bytes', requestOf({ layerDeclarationFilePath: undefined, sssomFilePath: changedSetFilePath }), "the tag 'r1' of layer 'toy-rater' already names other bytes"],
	['the same bytes under another tag', requestOf({ layerDeclarationFilePath: undefined, versionTag: 'r2' }), "these bytes are already layer 'toy-rater' version 'r1'"],
].forEach(([what, request, expected]) => {
	taskList.push((args, next) => {
		publishing.run(request, (err) => {
			checkIncludes(`refused: ${what}`, err, expected);
			checkEqual(`refused, and the file unchanged: ${what}`, fileSha(), args.publishedSha);
			next('', args);
		});
	});
});

taskList.push((args, next) => {
	publishing.run(requestOf({ layerDeclarationFilePath: undefined, versionTag: 'r2', sssomFilePath: changedSetFilePath }), (err, result = {}) => {
		const versionRowList = readAll('SELECT versionTag, standardListJson, hubListJson, displayName FROM layerVersions ORDER BY rowid');
		checkEqual(
			'a later version takes the layer as its latest version has it, and brings no agent',
			[err, result.newAgentCount, versionRowList.map(({ versionTag }) => versionTag), versionRowList[1].standardListJson === versionRowList[0].standardListJson, versionRowList[1].displayName],
			['', 0, ['r1', 'r2'], true, 'toy rater 1'],
		);
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	checkEqual('the steps ran', err || '', '');
	fs.rmSync(folder, { recursive: true, force: true });
	finish();
});
