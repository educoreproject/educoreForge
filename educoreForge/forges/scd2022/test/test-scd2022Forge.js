#!/usr/bin/env node
'use strict';

// test-scd2022Forge.js — the SCD 2022 edition forge bundle (IEEE 1484.20.3-2022, the community Markdown at scd-staging fbf2a0f6),
// Docker-free. WRITTEN RED in odite P1c (INGENIOUS_SNUFFBOX, 2026-12-04), before the bundle exists: until it does, every
// expectation FAILS BY NAME ("not checked: <file> absent"), never by a crash.
//
// Every expected number is the P1c survey's MEASUREMENT of the source (odite/P1c/SURVEY-P1c.md sections 1 and 3; evidence
// measure-2022-vs-draft.out, made by a scratch parser that shares no code with the forge). Nothing here was read back from forge output.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the SCD 2022 edition forge: bundle, counts, carried cells, NOTE rows, errata, refusals, determinism, round trip
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 every expectation PASS and every twin observed RED;  1 otherwise (and always 1 until forges/scd2022 is built).
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();
const roundTripHarness = require('../../../lib/forge-framework/roundTripHarness/roundTripHarness')();

const BUNDLE_DIR = path.join(__dirname, '..');
const SNAPSHOT_DIR = path.join(BUNDLE_DIR, 'assets', 'standardSourceData', '01');
const SOURCE_FILE_NAME = '1484.20.3-2022.md';
const SOURCE_SHA256 = 'f51cd489e1fb3796bde70ecf43cd7894c487fc63d93b1b6f6675f4cfbde9562d';
const STANDARD_SOURCE = 'SCD-2022';

const REQUIRED_BUNDLE_FILE_LIST = Object.freeze([
	'parserDescriptor.ini', 'package.json', 'forgeScd2022.js', 'roundTripValidator.js', 'ownershipRuleDeclaration.json',
	'README_identityRules.md', 'README_ERRATA.md', 'README_ValidationCertificate.md',
	'lib/scd2022ForgeDeclaration.js', 'lib/scd2022Hooks.js', 'lib/scd2022Identity.js', 'lib/scd2022SourceProfiles.js', 'lib/scd2022TableLoader.js',
	'lib/scd2022Walk.js', 'lib/scd2022RoundTripPair.js', 'lib/sourceProfile/01.json',
	`assets/standardSourceData/01/${SOURCE_FILE_NAME}`, 'assets/standardSourceData/01/LICENSE', 'assets/standardSourceData/01/SHA256SUMS',
	'assets/standardSourceData/01/standardSourceLocation', 'assets/standardSourceData/01/README_PROVENANCE.md',
]);
const REQUIRED_DESCRIPTOR_LINE_LIST = Object.freeze([
	`standardName=${STANDARD_SOURCE}`, 'entryModule=forgeScd2022.js', 'roundTripValidator=roundTripValidator.js', 'defaultSnapshot=01', `sourceFile=${SOURCE_FILE_NAME}`,
]);

// SURVEY §1, §3: 6 classes, 11/7/6/5/7/6 properties, 2 option sets with 6 + 2 values; no namespace node (Table 10 is not carried, R3)
const EXPECTED_NODE_COUNT_BY_ROLE = Object.freeze({ DmeStandardRoot: 1, DmeClass: 6, DmeProperty: 42, DmeOptionSet: 2, DmeOptionValue: 8 });
const EXPECTED_EDGE_COUNT_BY_TYPE = Object.freeze({ HAS_CLASS: 6, HAS_PROPERTY: 42, HAS_OPTION_SET: 2, HAS_VALUE: 8 });
const EXPECTED_PROPERTY_COUNT_BY_CLASS = Object.freeze({
	CompetencyDefinition: 11, CompetencyFramework: 7, ResourceAssociation: 6, Rubric: 5, RubricCriterion: 7, RubricCriterionLevel: 6,
});
const EXPECTED_OPTION_VALUE_NAME_LIST_BY_SET = Object.freeze({
	'scd2022:ResourceAssociation/associationType/vocab': ['conformsTo', 'hasMember', 'hasPart', 'hasSubframework', 'isSupportedBy', 'requires'],
	'scd2022:Rubric/method/vocab': ['automated', 'manual'],
});
const EXPECTED_LABEL_BY_ROLE = Object.freeze({ DmeClass: 'Scd2022Class', DmeProperty: 'Scd2022Property', DmeOptionSet: 'Scd2022OptionSet', DmeOptionValue: 'Scd2022OptionValue' });
// SURVEY §1: 27 Definition cells cite NOTEs (Table 1: 4, Table 5: 3, the property tables: 20)
const EXPECTED_REFERRING_DEFINITION_COUNT = 27;
// verbatim cells, each as the source writes it (never repaired, never renamed)
const EXPECTED_VERBATIM_CELL_LIST = Object.freeze([
	{ stableId: 'scd2022:RubricCriterion/name', propertyName: 'range', expected: 'rdfs:Literal rdf:langString', why: 'the Range column is carried as range, verbatim (no separator)' },
	{ stableId: 'scd2022:RubricCriterion/name', propertyName: 'ordinality', expected: 'M', why: 'E1: M with 0..1, carried' },
	{ stableId: 'scd2022:RubricCriterion/name', propertyName: 'sourceErratum', expected: 'E1', why: 'E1 is stamped on its node' },
	{ stableId: 'scd2022:CompetencyDefinition/hasCriterion', propertyName: 'sourceErratum', expected: 'E2', why: 'E2: O with Card. 1' },
	{ stableId: 'scd2022:CompetencyDefinition/referenceCode', propertyName: 'cardinality', expected: '0..*', why: 'the draft\'s D3 does not hold in this edition' },
	{ stableId: 'scd2022:CompetencyDefinition/hasCriterion', propertyName: 'description', expected: 'Resource identifying a specific criterion in a Rubric.', why: 'the 2022 definition, verbatim' },
	{ stableId: 'scd2022:Rubric/method/vocab/automated', propertyName: 'domain', expected: 'skos:ConceptScheme', why: 'Table 7 has all 4 cells in this edition' },
	{ stableId: 'scd2022:Rubric/method/vocab/automated', propertyName: 'range', expected: 'skos:Concept', why: 'Table 7 has all 4 cells in this edition' },
	{ stableId: 'scd2022:CompetencyDefinition/competencyStatement', propertyName: 'referencedNotes', expected: 'NOTE 3—This property is an unstructured, literal text of the CompetencyDefinition.\nNOTE 4—The data value may be expressed in multiple languages with no more than one instance per language.', why: 'the cited NOTEs of Table 2, verbatim' },
	{ stableId: 'scd2022:CompetencyDefinition', propertyName: 'referencedNotes', expected: 'NOTE 1—Actor may include persons, teams, and organizations.', why: 'Table 1 NOTE 1 (the colspan row), verbatim, its trailing spaces declared by M1 elsewhere' },
	{ stableId: 'scd2022:Rubric', propertyName: 'referencedNotes', expected: 'NOTE 3—A Rubric may have one or more instances of RubricCriterion.', why: 'Table 1 NOTE 3' },
	{ stableId: 'scd2022:ResourceAssociation/associationType/vocab', propertyName: 'sectionHeading', expected: '5.3.1 Controlled vocabulary for ResourceAssociation Type', why: 'the heading the table sits under' },
	{ stableId: 'scd2022:Rubric/method/vocab', propertyName: 'sectionHeading', expected: '5.4 Rubric', why: 'the heading the table sits under' },
]);
const STABLE_ID_PATTERN = /^scd2022:(root|[A-Za-z][A-Za-z0-9]*(\/[A-Za-z][A-Za-z0-9]*(\/vocab(\/[A-Za-z][A-Za-z0-9]*)?)?)?)$/;
// the round trip's declared omissions (SURVEY §3): Table 10's 12 cells, 8 captions (all but 5 and 7), 14 uncited NOTEs
const EXPECTED_OMISSION_COUNT_BY_KIND = Object.freeze({ suitableNamespaceTable: 12, tableCaption: 8, unreferencedNote: 14 });

// the refusal fixtures: a one-line fault in a copy of the real source, and the words the refusal must contain
const REFUSAL_FIXTURE_LIST = Object.freeze([
	{ fixtureName: 'r1_colspanInUndeclaredTable', why: 'Table 7 gains a NOTE row, which the profile does not declare for it',
		faultFrom: (sourceText) => sourceText.replace('<tr><td>manual</td><td>Manual method of evaluation.</td><td>skos:ConceptScheme</td><td>skos:Concept</td></tr>\n', '<tr><td>manual</td><td>Manual method of evaluation.</td><td>skos:ConceptScheme</td><td>skos:Concept</td></tr>\n<tr><td colspan="4">NOTE 1—An invented note.</td></tr>\n'),
		refusalPatternList: [/Table 7/, /colspan/] },
	{ fixtureName: 'r2_noteRowNotLast', why: 'Table 4\'s NOTE row moves above its last property row',
		faultFrom: (sourceText) => sourceText.replace(/(<tr><td>5\.3\.6<\/td>[^\n]*\n)(<tr><td colspan="6">[^\n]*\n)/, '$2$1'), refusalPatternList: [/Table 4/, /last row/] },
	{ fixtureName: 'r3_colspanWidth', why: 'Table 3\'s NOTE cell spans 5 columns, not the header\'s 6',
		faultFrom: (sourceText) => sourceText.replace('<tr><td colspan="6">NOTE 1—5.2.8', '<tr><td colspan="5">NOTE 1—5.2.8'), refusalPatternList: [/Table 3/, /colspan/] },
	{ fixtureName: 'r4_noteNumberGap', why: 'Table 5\'s NOTE 3 is renumbered 4, leaving a gap',
		faultFrom: (sourceText) => sourceText.replace('NOTE 3—The hasSubframework property', 'NOTE 4—The hasSubframework property'), refusalPatternList: [/Table 5/, /NOTE/] },
	{ fixtureName: 'r5_undeclaredTrailingSpace', why: 'Table 3\'s NOTE cell gains a trailing space no erratum declares',
		faultFrom: (sourceText) => sourceText.replace('the ResourceAssociation instances within the framework are authoritative.</td></tr>', 'the ResourceAssociation instances within the framework are authoritative. </td></tr>'), refusalPatternList: [/Table 3/, /trailing/] },
	{ fixtureName: 'r6_undeclaredClauseNumberInNote', why: 'Table 5\'s NOTE 1 gains a clause number no E4 entry declares',
		faultFrom: (sourceText) => sourceText.replace('NOTE 1—This may imply that the member', 'NOTE 1—5.3.9 This may imply that the member'), refusalPatternList: [/Table 5/, /NOTE 1/, /E4/] },
	{ fixtureName: 'r7_extraCell', why: 'a Table 2 row gains a seventh cell',
		faultFrom: (sourceText) => sourceText.replace('<td>rdf:langString</td><td>M</td><td>1</td></tr>', '<td>rdf:langString</td><td>M</td><td>1</td><td>extra</td></tr>'), refusalPatternList: [/Table 2/, /7 cells/] },
	{ fixtureName: 'r8_noteCitedInAnotherForm', why: 'a Definition cites a NOTE outside the declared form',
		faultFrom: (sourceText) => sourceText.replace('Human readable expression that describes a competency. See NOTE 3 and NOTE 4.', 'Human readable expression that describes a competency. See NOTES 3, 4.'), refusalPatternList: [/mentions a NOTE outside the declared citation form/] },
	{ fixtureName: 'r9_danglingNoteCitation', why: 'a Definition cites a NOTE its table does not state',
		faultFrom: (sourceText) => sourceText.replace('Origin node in a ResourceAssociation.', 'Origin node in a ResourceAssociation. See NOTE 9.'), refusalPatternList: [/Table 4/, /NOTE its table does not state/] },
]);

const temporaryDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'test-scd2022Forge-'));
const cloneJson = (candidate) => JSON.parse(JSON.stringify(candidate));
const missingBundleFileList = REQUIRED_BUNDLE_FILE_LIST.filter((relativePath) => !fs.existsSync(path.join(BUNDLE_DIR, relativePath)));
const isBundlePresent = missingBundleFileList.length === 0;
const absenceText = `not checked: forges/scd2022 is not built (${missingBundleFileList.slice(0, 3).join(', ')}${missingBundleFileList.length > 3 ? ', …' : ''} absent)`;
const failAbsent = (labelList, reasonText = absenceText) => labelList.forEach((oneLabel) => harness.ok(oneLabel, false, reasonText));

const forgeOf = ({ sourcePath }, callback) => require(path.join(BUNDLE_DIR, 'forgeScd2022'))({ embedder: null }).forge({ sourcePath, owner: 'test', skipEmbedding: true }, callback);
const nodeByStableIdFrom = (forgeResult) => forgeResult.nodes.reduce((byStableId, oneNode) => ({ ...byStableId, [oneNode.stableId]: oneNode }), {});
const sortedPairText = (countByName) => JSON.stringify(Object.keys(countByName).sort().map((oneName) => [oneName, countByName[oneName]]));

// fixtureSnapshotFrom — a copy of snapshot 01 with the source text faulted; SHA256SUMS rewritten to match unless keepSums
const fixtureSnapshotFrom = ({ fixtureName, faultFrom, keepSums }) => {
	const fixtureDirPath = path.join(temporaryDirPath, fixtureName, 'standardSourceData', '01');
	fs.cpSync(SNAPSHOT_DIR, fixtureDirPath, { recursive: true });
	const sourcePath = path.join(fixtureDirPath, SOURCE_FILE_NAME);
	const originalText = fs.readFileSync(sourcePath, 'utf8');
	const faultedText = faultFrom(originalText);
	fs.writeFileSync(sourcePath, faultedText);
	if (keepSums !== true) {
		const sumsPath = path.join(fixtureDirPath, 'SHA256SUMS');
		const faultedSha = crypto.createHash('sha256').update(faultedText).digest('hex');
		fs.writeFileSync(sumsPath, fs.readFileSync(sumsPath, 'utf8').replace(SOURCE_SHA256, faultedSha));
	}
	return { sourcePath, isFaulted: faultedText !== originalText };
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	harness.section('(a) the bundle: files, descriptor, snapshot integrity, provenance');
	REQUIRED_BUNDLE_FILE_LIST.forEach((relativePath) => harness.ok(`a_file ${relativePath} exists`, fs.existsSync(path.join(BUNDLE_DIR, relativePath)), 'absent'));
	const descriptorPath = path.join(BUNDLE_DIR, 'parserDescriptor.ini');
	const descriptorText = fs.existsSync(descriptorPath) ? fs.readFileSync(descriptorPath, 'utf8') : '';
	harness.ok('a_descriptor carries the [parserDescriptor] header and the five keys', /^\[parserDescriptor\]$/m.test(descriptorText) && REQUIRED_DESCRIPTOR_LINE_LIST.every((oneLine) => descriptorText.split('\n').indexOf(oneLine) !== -1), descriptorText === '' ? 'parserDescriptor.ini absent' : descriptorText.slice(0, 200));
	const sourcePath = path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME);
	const sourceSha = fs.existsSync(sourcePath) ? crypto.createHash('sha256').update(fs.readFileSync(sourcePath)).digest('hex') : 'absent';
	harness.equal('a_snapshot the source is scd-staging fbf2a0f6 byte for byte', sourceSha, SOURCE_SHA256);
	const licencePath = path.join(SNAPSHOT_DIR, 'LICENSE');
	harness.match('a_snapshot LICENSE is Apache 2.0', fs.existsSync(licencePath) ? fs.readFileSync(licencePath, 'utf8').slice(0, 200) : 'absent', /Apache License\s+Version 2\.0/);
	const provenancePath = path.join(SNAPSHOT_DIR, 'README_PROVENANCE.md');
	const provenanceText = fs.existsSync(provenancePath) ? fs.readFileSync(provenancePath, 'utf8') : '';
	harness.ok('a_provenance says the source is the community Markdown of the 2022 edition at fbf2a0f6, not the IEEE PDF', /community Markdown/.test(provenanceText) && /fbf2a0f6/.test(provenanceText) && /not the IEEE PDF/.test(provenanceText), provenanceText === '' ? 'absent' : 'a required phrase is missing');
	const identityRulesPath = path.join(BUNDLE_DIR, 'README_identityRules.md');
	const identityRulesText = fs.existsSync(identityRulesPath) ? fs.readFileSync(identityRulesPath, 'utf8') : '';
	harness.ok('a_identityRules says EDUcore asserts the edition pairing and why declaredBy reads SCD-2022 (ruling R5)', /EDUcore asserts/.test(identityRulesText) && /declaredBy/.test(identityRulesText) && /subjectSource/.test(identityRulesText), identityRulesText === '' ? 'absent' : 'a required phrase is missing');
	next('', args);
});

const FORGE_LABEL_LIST = Object.freeze([
	'b_forge over snapshot 01 succeeds', 'b_metadata version is the 2022 label, from the provenance file', 'b_count node count by role', 'b_count edge count by type',
	'b_count properties per class', 'b_identity every stableId matches the identity pattern', 'b_identity every node carries _source SCD-2022',
	'b_identity every node carries its Scd2022 label, and no node an Scd label of the draft', 'b_identity the root declares the family SCD (an edition is a release, R2)',
	'c_cells no node carries termIri, termNamespace, rangeIncludes or a namespace role (the edition has no Clause 8)',
	'c_cells the option values of each Option Set', 'c_cells no Option Value carries a clauseRef', 'c_cells verbatim cells, NOTEs, errata stamps',
	'c_notes every definition that says See NOTE carries those NOTEs verbatim',
]);
taskList.push((args, next) => {
	harness.section('(b) the forge over snapshot 01: counts and identity;  (c) the carried cells');
	if (!isBundlePresent) {
		failAbsent(FORGE_LABEL_LIST);
		next('', args);
		return;
	}
	forgeOf({ sourcePath: path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME) }, (forgeError, forgeResult) => {
		harness.ok(FORGE_LABEL_LIST[0], !forgeError, forgeError);
		if (forgeError) {
			failAbsent(FORGE_LABEL_LIST.slice(1), 'not checked: the forge over snapshot 01 refused (see b_forge)');
			next('', args);
			return;
		}
		const { nodes, edges } = forgeResult;
		harness.ok(FORGE_LABEL_LIST[1], /^1484\.20\.3-2022/.test(forgeResult.metadata.version) && /fbf2a0f6/.test(forgeResult.metadata.version) && forgeResult.metadata.versionSource === 'provenance-file', JSON.stringify({ version: forgeResult.metadata.version, versionSource: forgeResult.metadata.versionSource }));
		const countByRole = nodes.reduce((byRole, oneNode) => ({ ...byRole, [oneNode.role]: (byRole[oneNode.role] || 0) + 1 }), {});
		harness.equal(FORGE_LABEL_LIST[2], sortedPairText(countByRole), sortedPairText(EXPECTED_NODE_COUNT_BY_ROLE));
		const countByType = edges.reduce((byType, oneEdge) => ({ ...byType, [oneEdge.type]: (byType[oneEdge.type] || 0) + 1 }), {});
		harness.equal(FORGE_LABEL_LIST[3], sortedPairText(countByType), sortedPairText(EXPECTED_EDGE_COUNT_BY_TYPE));
		const propertyCountByClass = nodes.filter((oneNode) => oneNode.role === 'DmeProperty').reduce((byClass, oneNode) => {
			const className = oneNode.stableId.split('/')[0].replace(/^scd2022:/, '');
			return { ...byClass, [className]: (byClass[className] || 0) + 1 };
		}, {});
		harness.equal(FORGE_LABEL_LIST[4], sortedPairText(propertyCountByClass), sortedPairText(EXPECTED_PROPERTY_COUNT_BY_CLASS));
		const unpatternedList = nodes.filter((oneNode) => !STABLE_ID_PATTERN.test(oneNode.stableId)).map((oneNode) => oneNode.stableId);
		harness.ok(FORGE_LABEL_LIST[5], unpatternedList.length === 0, unpatternedList.slice(0, 5).join(', '));
		harness.ok(FORGE_LABEL_LIST[6], nodes.every((oneNode) => oneNode.properties._source === STANDARD_SOURCE), `a node without _source ${STANDARD_SOURCE}`);
		const mislabelledList = nodes.filter((oneNode) => oneNode.role !== 'DmeStandardRoot' && (oneNode.labels.indexOf(EXPECTED_LABEL_BY_ROLE[oneNode.role]) === -1 || oneNode.labels.some((oneLabel) => /^Scd(?!2022)[A-Z]/.test(oneLabel)))).map((oneNode) => `${oneNode.stableId} ${JSON.stringify(oneNode.labels)}`);
		harness.ok(FORGE_LABEL_LIST[7], mislabelledList.length === 0, mislabelledList.slice(0, 3).join('; '));
		const rootNode = nodes.find((oneNode) => oneNode.role === 'DmeStandardRoot');
		harness.ok(FORGE_LABEL_LIST[8], rootNode !== undefined && rootNode.properties.standardFamily === 'SCD' && rootNode.stableId === 'scd2022:root', JSON.stringify(rootNode && { stableId: rootNode.stableId, standardFamily: rootNode.properties.standardFamily }));
		const clause8BearingList = nodes.filter((oneNode) => ['termIri', 'termNamespace', 'termDescription', 'scdAnnotation', 'rangeIncludes'].some((propertyName) => oneNode.properties[propertyName] !== undefined) || oneNode.role === 'DmeSupport').map((oneNode) => oneNode.stableId);
		harness.ok(FORGE_LABEL_LIST[9], clause8BearingList.length === 0, clause8BearingList.slice(0, 5).join(', '));
		const valueNameListBySet = nodes.filter((oneNode) => oneNode.role === 'DmeOptionValue').reduce((bySet, oneNode) => {
			const setStableId = oneNode.stableId.replace(/\/[^/]+$/, '');
			return { ...bySet, [setStableId]: (bySet[setStableId] || []).concat([oneNode.properties.name]).sort() };
		}, {});
		harness.equal(FORGE_LABEL_LIST[10], JSON.stringify(valueNameListBySet, Object.keys(valueNameListBySet).sort()), JSON.stringify(EXPECTED_OPTION_VALUE_NAME_LIST_BY_SET, Object.keys(EXPECTED_OPTION_VALUE_NAME_LIST_BY_SET).sort()));
		const valueClauseRefList = nodes.filter((oneNode) => oneNode.role === 'DmeOptionValue' && oneNode.properties.clauseRef !== undefined).map((oneNode) => oneNode.stableId);
		harness.ok(FORGE_LABEL_LIST[11], valueClauseRefList.length === 0, valueClauseRefList.join(', '));
		const nodeByStableId = nodeByStableIdFrom(forgeResult);
		const wrongCellList = EXPECTED_VERBATIM_CELL_LIST.filter((oneCell) => !nodeByStableId[oneCell.stableId] || nodeByStableId[oneCell.stableId].properties[oneCell.propertyName] !== oneCell.expected);
		harness.ok(FORGE_LABEL_LIST[12], wrongCellList.length === 0, JSON.stringify(wrongCellList.map((oneCell) => [oneCell.why, oneCell.stableId, oneCell.propertyName, nodeByStableId[oneCell.stableId] ? nodeByStableId[oneCell.stableId].properties[oneCell.propertyName] : 'absent'])));
		const referringList = nodes.filter((oneNode) => /See NOTE \d+/.test(oneNode.properties.description || ''));
		const unansweredList = referringList.filter((oneNode) => [...oneNode.properties.description.match(/See (NOTE \d+(?: and NOTE \d+)*)/)[1].matchAll(/NOTE (\d+)/g)].some((noteMatch) => !new RegExp(`(^|\\n)NOTE ${noteMatch[1]}—.+`).test(oneNode.properties.referencedNotes || '')));
		harness.ok(FORGE_LABEL_LIST[13], referringList.length === EXPECTED_REFERRING_DEFINITION_COUNT && unansweredList.length === 0, `${referringList.length} definitions refer to a NOTE; unanswered: ${unansweredList.map((oneNode) => oneNode.stableId).join(', ')}`);
		next('', { ...args, forgeResult });
	});
});

taskList.push((args, next) => {
	harness.section('(d) the refusals, each fixture refused BY NAME; one byte appended is refused at source verification');
	const injectedLabel = 'd_injected one byte appended to the snapshot (SHA256SUMS kept) is refused at source verification';
	if (!isBundlePresent) {
		failAbsent(REFUSAL_FIXTURE_LIST.map((oneFixture) => `d_refusal ${oneFixture.fixtureName}: ${oneFixture.why}`).concat([injectedLabel]));
		next('', args);
		return;
	}
	const fixtureTaskList = new taskListPlus();
	REFUSAL_FIXTURE_LIST.forEach((oneFixture) => fixtureTaskList.push((fixtureArgs, fixtureNext) => {
		const { sourcePath, isFaulted } = fixtureSnapshotFrom(oneFixture);
		harness.ok(`d_fixture ${oneFixture.fixtureName} actually changed the source`, isFaulted, 'the fault pattern no longer matches the source: fix the fixture, not the forge');
		forgeOf({ sourcePath }, (forgeError) => {
			const refusalText = String(forgeError || '');
			harness.ok(`d_refusal ${oneFixture.fixtureName}: ${oneFixture.why}`, refusalText !== '' && oneFixture.refusalPatternList.every((onePattern) => onePattern.test(refusalText)), refusalText === '' ? 'the forge ACCEPTED the faulted source' : refusalText.slice(0, 300));
			fixtureNext('', fixtureArgs);
		});
	}));
	fixtureTaskList.push((fixtureArgs, fixtureNext) => {
		const { sourcePath } = fixtureSnapshotFrom({ fixtureName: 'injectedByte', faultFrom: (sourceText) => `${sourceText}x`, keepSums: true });
		forgeOf({ sourcePath }, (forgeError) => {
			const refusalText = String(forgeError || '');
			harness.ok(injectedLabel, /sha256|SHA256SUMS|checksum/i.test(refusalText) && new RegExp(SOURCE_FILE_NAME.replace(/\./g, '\\.')).test(refusalText), refusalText === '' ? 'the forge ACCEPTED a changed byte' : refusalText.slice(0, 300));
			fixtureNext('', fixtureArgs);
		});
	});
	pipeRunner(fixtureTaskList.getList(), {}, () => next('', args));
});

const DETERMINISM_LABEL = 'e_determinism two forges of snapshot 01 are byte-identical';
taskList.push((args, next) => {
	harness.section('(e) determinism');
	if (!args.forgeResult) {
		failAbsent([DETERMINISM_LABEL], isBundlePresent ? 'not checked: no forge result (see b_forge)' : absenceText);
		next('', args);
		return;
	}
	forgeOf({ sourcePath: path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME) }, (forgeError, secondResult) => {
		harness.ok(DETERMINISM_LABEL, !forgeError && JSON.stringify({ nodes: secondResult.nodes, edges: secondResult.edges }) === JSON.stringify({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges }), forgeError || 'the two forges differ');
		next('', args);
	});
});

// (f) the errata both ways: removed from the profile, the strict loader refuses the real source; outlived by a repaired source, the
// loader refuses the stale erratum (self-retiring)
const ERRATUM_REMOVED_LIST = Object.freeze([
	{ caseName: 'M1 (Table 1)', profileWithout: (profile) => ({ ...profile, tableNoteRowRule: { ...profile.tableNoteRowRule, trailingWhitespaceErratumList: profile.tableNoteRowRule.trailingWhitespaceErratumList.filter((oneEntry) => oneEntry.tableNumber !== 1) } }), refusalPattern: /Table 1's NOTE row ends with 2 trailing space\(s\) where 0 is declared/ },
	{ caseName: 'E4 (Table 6 NOTE 3)', profileWithout: (profile) => ({ ...profile, tableNoteRowRule: { ...profile.tableNoteRowRule, clauseNumberedNoteErratumList: profile.tableNoteRowRule.clauseNumberedNoteErratumList.filter((oneEntry) => !(oneEntry.tableNumber === 6 && oneEntry.noteNumber === '3')) } }), refusalPattern: /Table 6 NOTE 3 begins with the clause number '5\.4\.8', and no E4 entry declares it/ },
]);
const SOURCE_REPAIRED_LIST = Object.freeze([
	{ caseName: 'E1', repairFrom: (sourceText) => sourceText.replace('<tr><td>5.5.2</td><td>name</td><td>Name of this resource. See NOTE 3.</td><td>rdfs:Literal rdf:langString</td><td>M</td><td>0..1</td></tr>', '<tr><td>5.5.2</td><td>name</td><td>Name of this resource. See NOTE 3.</td><td>rdfs:Literal rdf:langString</td><td>M</td><td>1</td></tr>'), refusalPattern: /erratum E1 declares Table 8 row '5\.5\.2' Card\. is "0\.\.1", which the source no longer says: retire the erratum/ },
	{ caseName: 'E2', repairFrom: (sourceText) => sourceText.replace('in a Rubric.</td><td>RubricCriterion</td><td>O</td>', 'in a Rubric.</td><td>RubricCriterion</td><td>M</td>'), refusalPattern: /erratum E2 declares Table 2 row '5\.1\.6' Ord\. is "O", which the source no longer says: retire the erratum/ },
	{ caseName: 'M1', repairFrom: (sourceText) => sourceText.replace('NOTE 4—Points to any number of instances of RubricCriterionLevel.  </td></tr>', 'NOTE 4—Points to any number of instances of RubricCriterionLevel.</td></tr>'), refusalPattern: /Table 1's NOTE row ends with 0 trailing space\(s\) where 2 is declared/ },
	{ caseName: 'E4', repairFrom: (sourceText) => sourceText.replace('NOTE 3—5.4.8 A typical holistic rubric', 'NOTE 3—A typical holistic rubric'), refusalPattern: /erratum E4 declares Table 6 NOTE 3 begins with '5\.4\.8', which the source no longer says: retire the erratum/ },
]);
const ERRATA_LABEL_LIST = Object.freeze(['f_control the declared profile reads the real source']
	.concat(ERRATUM_REMOVED_LIST.map((oneCase) => `f_erratumRemoved ${oneCase.caseName}: the strict loader refuses the real source`))
	.concat(SOURCE_REPAIRED_LIST.map((oneCase) => `f_sourceRepaired ${oneCase.caseName}: the stale erratum is refused (self-retiring)`)));
taskList.push((args, next) => {
	harness.section('(f) the errata both ways');
	if (!isBundlePresent) {
		failAbsent(ERRATA_LABEL_LIST);
		next('', args);
		return;
	}
	const tableLoader = require(path.join(BUNDLE_DIR, 'lib', 'scd2022TableLoader'));
	const declaredProfile = require(path.join(BUNDLE_DIR, 'lib', 'sourceProfile', '01.json'));
	const realSourceText = fs.readFileSync(path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME), 'utf8');
	const controlVerdict = tableLoader.loaderFor({ sourceProfile: declaredProfile }).readTables({ sourceText: realSourceText });
	harness.ok(ERRATA_LABEL_LIST[0], controlVerdict.refusalText === undefined, controlVerdict.refusalText);
	ERRATUM_REMOVED_LIST.forEach((oneCase, caseIndex) => {
		const verdict = tableLoader.loaderFor({ sourceProfile: oneCase.profileWithout(cloneJson(declaredProfile)) }).readTables({ sourceText: realSourceText });
		harness.ok(ERRATA_LABEL_LIST[1 + caseIndex], verdict.refusalText !== undefined && oneCase.refusalPattern.test(verdict.refusalText), verdict.refusalText === undefined ? 'ACCEPTED without the erratum' : verdict.refusalText);
	});
	SOURCE_REPAIRED_LIST.forEach((oneCase, caseIndex) => {
		const repairedText = oneCase.repairFrom(realSourceText);
		const verdict = tableLoader.loaderFor({ sourceProfile: declaredProfile }).readTables({ sourceText: repairedText });
		harness.ok(ERRATA_LABEL_LIST[1 + ERRATUM_REMOVED_LIST.length + caseIndex], repairedText !== realSourceText && verdict.refusalText !== undefined && oneCase.refusalPattern.test(verdict.refusalText), repairedText === realSourceText ? 'the repair pattern no longer matches the source: fix the fixture' : (verdict.refusalText === undefined ? 'ACCEPTED the repaired source' : verdict.refusalText));
	});
	next('', args);
});

// (g) the round trip over the graph double: clean over the certificate's domain, the pinned omissions, and RED twins. A twin is red
// when the emitter faults (named) or the verdict is not clean.
const verdictOverDouble = ({ forgeResult, outputName }, callback) => {
	const outputPath = path.join(temporaryDirPath, outputName);
	fs.mkdirSync(outputPath, { recursive: true });
	require(path.join(BUNDLE_DIR, 'roundTripValidator')).validateWithReader({ reader: roundTripHarness.graphDoubleFrom({ forgeResult }), snapshotPath: SNAPSHOT_DIR, outputPath, graphIdentity: { containerName: 'graphDouble' } }, callback);
};
const copyWithEdges = ({ graph, originalStableId, copyStableId, propertyOverrides }) => {
	const original = graph.nodes.find((oneNode) => oneNode.stableId === originalStableId);
	graph.nodes.push({ ...cloneJson(original), stableId: copyStableId, properties: { ...cloneJson(original.properties), _id: copyStableId, scd2022StableId: copyStableId, ...(propertyOverrides || {}) } });
	graph.edges.filter((oneEdge) => oneEdge.toRef.id === originalStableId || oneEdge.fromRef.id === originalStableId).forEach((oneEdge) => graph.edges.push({ ...cloneJson(oneEdge), toRef: oneEdge.toRef.id === originalStableId ? { ...oneEdge.toRef, id: copyStableId } : oneEdge.toRef, fromRef: oneEdge.fromRef.id === originalStableId ? { ...oneEdge.fromRef, id: copyStableId } : oneEdge.fromRef }));
};
const graphFaultTwinList = Object.freeze([
	// the four the work order names
	{ twinName: 'w1_droppedNote', redPattern: null, mutate: (graph) => { const oneNode = graph.nodes.find((candidate) => candidate.stableId === 'scd2022:CompetencyDefinition/competencyStatement'); oneNode.properties.referencedNotes = oneNode.properties.referencedNotes.split('\n').filter((noteLine) => !noteLine.startsWith('NOTE 4—')).join('\n'); } },
	{ twinName: 'w2_extraPropertyRow', redPattern: null, mutate: (graph) => copyWithEdges({ graph, originalStableId: 'scd2022:Rubric/name', copyStableId: 'scd2022:Rubric/inventedProperty', propertyOverrides: { name: 'inventedProperty', path: 'Rubric.inventedProperty', clauseRef: '5.4.9' } }) },
	{ twinName: 'w3_duplicateNode', redPattern: /both claim source row T2\|5\.1\.1|not the identity rule/, mutate: (graph) => copyWithEdges({ graph, originalStableId: 'scd2022:CompetencyDefinition/competencyStatement', copyStableId: 'scd2022:CompetencyDefinition/competencyStatementCopy' }) },
	{ twinName: 'w4_unreadCell', redPattern: /does not account for: 'rangeIncludes'/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:Rubric/name').properties.rangeIncludes = 'rdf:langString'; } },
	// the draft forge's emitter guards, restated here
	{ twinName: 'g1_orphanCopy', redPattern: /has 0 HAS_PROPERTY owner\(s\)/, mutate: (graph) => { const original = graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:Rubric/name'); graph.nodes.push({ ...cloneJson(original), stableId: 'scd2022:Rubric/nameOrphan', properties: { ...cloneJson(original.properties), _id: 'scd2022:Rubric/nameOrphan', scd2022StableId: 'scd2022:Rubric/nameOrphan' } }); } },
	{ twinName: 'g2_secondNodeForOneRow', redPattern: /both claim source row T2\|5\.1\.1/, mutate: (graph) => copyWithEdges({ graph, originalStableId: 'scd2022:CompetencyDefinition/competencyStatement', copyStableId: 'scd2022:CompetencyDefinition/competencyStatementTwo', propertyOverrides: { name: 'competencyStatementTwo', path: 'CompetencyDefinition.competencyStatementTwo' } }) },
	{ twinName: 'g3_stableIdOffTheRule', redPattern: /is not the identity rule's 'scd2022:Rubric\/name'/, mutate: (graph) => {
		const original = graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:Rubric/name');
		const newStableId = 'scd2022:Rubric/title';
		graph.edges.forEach((oneEdge) => { if (oneEdge.toRef.id === original.stableId) { oneEdge.toRef.id = newStableId; } if (oneEdge.fromRef.id === original.stableId) { oneEdge.fromRef.id = newStableId; } });
		original.stableId = newStableId;
		original.properties._id = newStableId;
		original.properties.scd2022StableId = newStableId;
	} },
	{ twinName: 'g4_duplicatedHasPropertyEdge', redPattern: /appears 2 times|2 HAS_PROPERTY owner/, mutate: (graph) => { graph.edges.push(cloneJson(graph.edges.find((oneEdge) => oneEdge.type === 'HAS_PROPERTY'))); } },
	{ twinName: 'g5_secondRootNode', redPattern: /holds 2 DmeStandardRoot nodes/, mutate: (graph) => { const rootNode = graph.nodes.find((oneNode) => oneNode.role === 'DmeStandardRoot'); graph.nodes.push({ ...cloneJson(rootNode), stableId: 'scd2022:root2', properties: { ...cloneJson(rootNode.properties), _id: 'scd2022:root2', scd2022StableId: 'scd2022:root2' } }); } },
	{ twinName: 'g6_sourceChangedOnANode', redPattern: /carries _source "SCD", not 'SCD-2022'/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:RubricCriterion/category').properties._source = 'SCD'; } },
	{ twinName: 'g7_edgePropertyAdded', redPattern: /carries predicate "exactMatch", where its type declares undefined/, mutate: (graph) => { graph.edges.find((oneEdge) => oneEdge.type === 'HAS_PROPERTY').properties.predicate = 'exactMatch'; } },
	{ twinName: 'g8_termIriAuthored', redPattern: /does not account for: 'termIri'/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:CompetencyDefinition/competencyStatement').properties.termIri = 'https://purl.org/ctdlasn/terms/competencyText'; } },
	{ twinName: 'g9_crossRefsFilled', redPattern: /declares no cross-reference/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:RubricCriterion/category').properties.crossRefs = JSON.stringify([{ system: 'scd', id: 'RubricCriterion/category' }]); } },
	{ twinName: 'g10_falseErratumStamped', redPattern: null, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:CompetencyDefinition/name').properties.sourceErratum = 'E9'; } },
	{ twinName: 'g11_uncitedNoteAttached', redPattern: null, mutate: (graph) => { graph.nodes.find((candidate) => candidate.stableId === 'scd2022:CompetencyDefinition/id').properties.referencedNotes = 'NOTE 1—5.1.12 The controlled vocabulary terms in Table 5 can be used in expressing either direct associations (i.e., as properties) or indirect associations using the ResourceAssociation (i.e., as concepts).'; } },
	{ twinName: 'g12_changedCell', redPattern: null, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:CompetencyDefinition/hasCriterion').properties.description = 'Resource that this competency definition acts as the rubric criterion for.'; } },
	{ twinName: 'g13_parentIdChanged', redPattern: /has parentId/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:Rubric/name').properties.parentId = 'scd2022:CompetencyDefinition'; } },
	{ twinName: 'g14_pathChanged', redPattern: /has path/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:Rubric/name').properties.path = 'Rubric.title'; } },
	{ twinName: 'g15_draftLabelOnANode', redPattern: /has labels/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:Rubric/name').labels = ['ForgedNode', 'ScdProperty', 'DmeProperty']; } },
	{ twinName: 'k1_labelsShuffledPlusStandardBase_isClean', expectClean: true, mutate: (graph) => { graph.nodes.filter((oneNode) => oneNode.role !== 'DmeStandardRoot').forEach((oneNode) => { oneNode.labels = [oneNode.labels[2], oneNode.labels[0], 'StandardBase', oneNode.labels[1]]; }); } },
	{ twinName: 'k2_bridgePairLabelOnANode_isClean', expectClean: true, mutate: (graph) => { const oneNode = graph.nodes.find((candidate) => candidate.stableId === 'scd2022:CompetencyDefinition'); oneNode.labels = oneNode.labels.concat(['StandardBase', 'BridgedRelation_SCD2022_SCD']); } },
]);
const ROUND_TRIP_LABEL_LIST = Object.freeze(['g_clean the untouched graph round-trips clean: invented 0, lost 0, every node accounted for', 'g_pinned the declared omissions per kind are exactly the pinned counts', 'g_domain the certificate\'s first line states the statement census the verdict reports']
	.concat(graphFaultTwinList.map((oneTwin) => (oneTwin.expectClean === true ? `g_twin ${oneTwin.twinName} round-trips CLEAN` : `g_twin ${oneTwin.twinName} observed RED`))));
taskList.push((args, next) => {
	harness.section('(g) the round trip over the graph double, the pinned omissions, the RED twins');
	if (!args.forgeResult) {
		failAbsent(ROUND_TRIP_LABEL_LIST, isBundlePresent ? 'not checked: no forge result (see b_forge)' : absenceText);
		next('', args);
		return;
	}
	const twinTaskList = new taskListPlus();
	twinTaskList.push((twinArgs, twinNext) => verdictOverDouble({ forgeResult: args.forgeResult, outputName: 'clean' }, (verdictError, verdict) => {
		harness.ok(ROUND_TRIP_LABEL_LIST[0], !verdictError && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0, verdictError || JSON.stringify({ roundTripClean: verdict.roundTripClean, inventedTotal: verdict.inventedTotal, lostTotal: verdict.lostTotal, invented: (verdict.inventedList || []).slice(0, 3), lost: (verdict.lostList || []).slice(0, 3) }));
		const countByKind = verdictError ? {} : verdict.explicitlyOmittedList.reduce((byKind, oneItem) => ({ ...byKind, [oneItem.kind]: (byKind[oneItem.kind] || 0) + 1 }), {});
		harness.equal(ROUND_TRIP_LABEL_LIST[1], sortedPairText(countByKind), sortedPairText(EXPECTED_OMISSION_COUNT_BY_KIND));
		const certificatePath = path.join(BUNDLE_DIR, 'README_ValidationCertificate.md');
		const certificateFirstLine = fs.existsSync(certificatePath) ? fs.readFileSync(certificatePath, 'utf8').split('\n').find((oneLine) => oneLine.trim() !== '' && !oneLine.startsWith('#')) || '' : '';
		const omittedTotal = verdictError ? -1 : verdict.explicitlyOmittedList.length;
		const comparedTotal = verdictError ? -1 : verdict.census.statementCensus.sourceStatementCount - omittedTotal;
		harness.ok(ROUND_TRIP_LABEL_LIST[2], !verdictError && certificateFirstLine.indexOf(`${verdict.census.statementCensus.sourceStatementCount} source statements`) !== -1 && certificateFirstLine.indexOf(`${comparedTotal} compared`) !== -1 && certificateFirstLine.indexOf(`${omittedTotal} omitted`) !== -1, JSON.stringify({ certificateFirstLine: certificateFirstLine.slice(0, 200), sourceStatementCount: verdict && verdict.census.statementCensus.sourceStatementCount, comparedTotal, omittedTotal }));
		twinNext('', twinArgs);
	}));
	graphFaultTwinList.forEach((oneTwin, twinIndex) => twinTaskList.push((twinArgs, twinNext) => {
		const mutatedGraph = cloneJson({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges });
		oneTwin.mutate(mutatedGraph);
		verdictOverDouble({ forgeResult: mutatedGraph, outputName: `twin-${oneTwin.twinName}` }, (verdictError, verdict) => {
			const faultText = String(verdictError || '');
			const isClean = faultText === '' && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0;
			const isRed = oneTwin.expectClean === true ? false : (oneTwin.redPattern === null ? (faultText !== '' || verdict.roundTripClean === false) : oneTwin.redPattern.test(faultText));
			harness.ok(ROUND_TRIP_LABEL_LIST[3 + twinIndex], oneTwin.expectClean === true ? isClean : isRed, faultText !== '' ? faultText.slice(0, 300) : JSON.stringify({ roundTripClean: verdict.roundTripClean, inventedTotal: verdict.inventedTotal, lostTotal: verdict.lostTotal }));
			twinNext('', twinArgs);
		});
	}));
	pipeRunner(twinTaskList.getList(), {}, () => next('', args));
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(temporaryDirPath, { recursive: true, force: true });
	harness.report();
});
