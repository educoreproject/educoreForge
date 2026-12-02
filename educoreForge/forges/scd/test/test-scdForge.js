#!/usr/bin/env node
'use strict';

// test-scdForge.js — the SCD forge bundle (IEEE 1484.20.3 working draft, scd-staging 439f092f), Docker-free.
// WRITTEN RED in odite P0 (STAID_INKWELL, 2026-11-30), before the bundle exists. P1 moves it to forges/scd/test/ unchanged in
// substance. Until P1 builds the bundle, every expectation below FAILS BY NAME ("not checked: <file> absent"), never by a crash.
//
// Every expected number is the P0 survey's MEASUREMENT of the source (odite/P0/SURVEY-scdDcterms-113026.md Q2, Q3; evidence
// scdTables-439f092f.json, made by a dry parser that shares no code with the forge). Nothing here was read back from forge output.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the SCD forge: bundle, counts, carried Clause 8 terms, errata, refusals, determinism, round trip
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 every expectation PASS and every twin observed RED;  1 otherwise (and always 1 until P1 builds forges/scd).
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
const SOURCE_SHA256 = '1f97bddb94ef6043b0f80b731dadc7ff4b7273c7f390cdd168bde73c6a5efbe9';

// the files P1 must build; any one absent means the forge-dependent expectations cannot run, and each fails by name
const REQUIRED_BUNDLE_FILE_LIST = Object.freeze([
	'parserDescriptor.ini', 'package.json', 'forgeScd.js', 'roundTripValidator.js', 'README_identityRules.md', 'README_ERRATA.md',
	'lib/scdForgeDeclaration.js', 'lib/scdSourceProfiles.js', 'lib/sourceProfile/01.json',
	`assets/standardSourceData/01/${SOURCE_FILE_NAME}`, 'assets/standardSourceData/01/LICENSE', 'assets/standardSourceData/01/SHA256SUMS',
	'assets/standardSourceData/01/standardSourceLocation', 'assets/standardSourceData/01/README_PROVENANCE.md',
]);
const REQUIRED_DESCRIPTOR_LINE_LIST = Object.freeze([
	'standardName=SCD', 'entryModule=forgeScd.js', 'roundTripValidator=roundTripValidator.js', 'defaultSnapshot=01', `sourceFile=${SOURCE_FILE_NAME}`,
]);

// SURVEY Q2: 6 + 92 + 2 + 8, plus the root
// P1 AMENDMENT 1 item 4 (supervisor ruling A): Table 11's 8 rows are DmeSupport namespace nodes
const EXPECTED_NODE_COUNT_BY_ROLE = Object.freeze({ DmeStandardRoot: 1, DmeClass: 6, DmeProperty: 92, DmeOptionSet: 2, DmeOptionValue: 8, DmeSupport: 8 });
const EXPECTED_PROPERTY_COUNT_BY_CLASS = Object.freeze({
	CompetencyDefinition: 26, CompetencyFramework: 18, ResourceAssociation: 10, Rubric: 12, RubricCriterion: 15, RubricCriterionLevel: 11,
});
// SURVEY Q2: the Namespace column of Tables 12 to 20 (106 rows; the 6 id rows carry no termIri at all)
const EXPECTED_TERM_NAMESPACE_COUNT = Object.freeze({ scd: 39, dcterms: 26, schema: 16, dcat: 6, ceasn: 5, ceterms: 3, adms: 3, ceds: 2 });
const EXPECTED_ID_PROPERTY_COUNT = 6;
const EXPECTED_OPTION_VALUE_NAME_LIST_BY_SET = Object.freeze({
	'scd:ResourceAssociation/associationType/vocab': ['conformsTo', 'hasMember', 'hasPart', 'hasSubframework', 'isSupportedBy', 'requires'],
	'scd:Rubric/method/vocab': ['automated', 'manual'],
});
// P1 AMENDMENT 1 item 5 (supervisor ruling C): no schemeIri is parsed out of prose; the annotation that states it is carried verbatim
const EXPECTED_METHOD_SCHEME_ANNOTATION = 'Concept in the scheme https://purl.ieee.org/sa/scd/vocab/rubricMethod.';
// the reused terms a bridge will use (SURVEY Q8), each [stableId, termIri, termNamespace], read off Tables 13 to 20 (P1 AMENDMENT 1
// item 4: the derived termCurie is dropped; the Namespace cell is carried verbatim)
const EXPECTED_REUSED_TERM_LIST = Object.freeze([
	['scd:CompetencyDefinition/competencyStatement', 'https://purl.org/ctdlasn/terms/competencyText', 'ceasn'],
	['scd:CompetencyDefinition/typeLabel', 'https://purl.org/ctdlasn/terms/competencyCategory', 'ceasn'],
	['scd:ResourceAssociation/weight', 'https://purl.org/ctdlasn/terms/weight', 'ceasn'],
	['scd:RubricCriterion/weight', 'https://purl.org/ctdlasn/terms/weight', 'ceasn'],
	['scd:RubricCriterionLevel/feedback', 'https://purl.org/ctdlasn/terms/feedback', 'ceasn'],
	['scd:CompetencyDefinition/ownedBy', 'https://purl.org/ctdl/terms/ownedBy', 'ceterms'],
	['scd:CompetencyFramework/ownedBy', 'https://purl.org/ctdl/terms/ownedBy', 'ceterms'],
	['scd:ResourceAssociation/ownedBy', 'https://purl.org/ctdl/terms/ownedBy', 'ceterms'],
	['scd:RubricCriterion/category', 'https://w3id.org/CEDStandards/terms/P001469', 'ceds'],
	['scd:RubricCriterionLevel/score', 'https://w3id.org/CEDStandards/terms/P001475', 'ceds'],
	['scd:CompetencyDefinition/name', 'http://purl.org/dc/terms/title', 'dcterms'],
	['scd:CompetencyFramework/authoritativeSource', 'http://purl.org/dc/terms/source', 'dcterms'],
	['scd:ResourceAssociation/associationType/vocab/hasPart', 'http://purl.org/dc/terms/hasPart', 'dcterms'],
	['scd:CompetencyDefinition/hasPart', 'http://purl.org/dc/terms/hasPart', 'dcterms'],
	['scd:Rubric/method/vocab/automated', 'https://purl.ieee.org/sa/scd/vocab/rubricMethod/automated', 'scd'],
]);
// SURVEY Q2 defects, carried verbatim (never repaired)
const EXPECTED_VERBATIM_CELL_LIST = Object.freeze([
	{ stableId: 'scd:CompetencyDefinition/referenceCode', propertyName: 'cardinality', expected: '0.1*', why: 'D3: not UML, carried as written' },
	{ stableId: 'scd:CompetencyFramework/conformsTo', propertyName: 'ordinality', expected: '', why: 'D4: the Ord. cell is empty' },
	{ stableId: 'scd:RubricCriterion/name', propertyName: 'ordinality', expected: 'M', why: 'D5: M with 0..1, carried' },
	{ stableId: 'scd:RubricCriterionLevel/isCompetencyDefinition', propertyName: 'ordinality', expected: 'O', why: 'D1: the short row read by its erratum' },
	{ stableId: 'scd:RubricCriterionLevel/isCompetencyDefinition', propertyName: 'cardinality', expected: '0..*', why: 'D1' },
	{ stableId: 'scd:RubricCriterionLevel/isCompetencyDefinition', propertyName: 'sourceErratum', expected: 'D1,D8', why: 'D1 is stamped on its node; P1 AMENDMENT 1 item 6 adds D8 (its Clause 8 Description says Rubric Criterion, not Rubric Criterion Level)' },
]);
const STABLE_ID_PATTERN = /^scd:(root|namespace:[A-Za-z][A-Za-z0-9]*|[A-Za-z][A-Za-z0-9]*(\/[A-Za-z][A-Za-z0-9]*(\/vocab(\/[A-Za-z][A-Za-z0-9]*)?)?)?)$/;

// the refusal fixtures: a one-line fault in a copy of the real source, and the words the refusal must contain (DESIGN §7)
const REFUSAL_FIXTURE_LIST = Object.freeze([
	{
		fixtureName: 'r1_clause5Clause8Mismatch', why: 'a Clause 8 row is removed, so Table 2 and Table 13 disagree',
		faultFrom: (sourceText) => sourceText.replace(/<tr><td>grantableBy<\/td><td><code>[^\n]*\n/, ''), refusalPatternList: [/Table 13/, /grantableBy/],
	},
	{
		fixtureName: 'r2_undeclaredShortRow', why: 'a Table 3 row loses a cell and no erratum declares it',
		faultFrom: (sourceText) => sourceText.replace(/(<tr><td>5\.2\.4<\/td><td>hasCompetencyDefinition<\/td>.*?)<td>O<\/td>/, '$1'), refusalPatternList: [/Table 3/, /5\.2\.4/],
	},
	{
		fixtureName: 'r4_scdIriSwapped', why: 'two scd rows of Table 13 swap IRIs, breaking 8.2 a) (an SCD term is its namespace IRI plus its alias)',
		faultFrom: (sourceText) => sourceText
			.replace('<tr><td>competencyLevel</td><td><code>https://purl.ieee.org/sa/scd/competencyLevel</code>', '<tr><td>competencyLevel</td><td><code>https://purl.ieee.org/sa/scd/hasCriterion</code>')
			.replace('<tr><td>hasCriterion</td><td><code>https://purl.ieee.org/sa/scd/hasCriterion</code>', '<tr><td>hasCriterion</td><td><code>https://purl.ieee.org/sa/scd/competencyLevel</code>'),
		refusalPatternList: [/8\.2 a\)/, /competencyLevel|hasCriterion/],
	},
	{
		fixtureName: 'r3_iriOutsideItsNamespace', why: 'a ceds row names an IRI that is not under Table 11\'s ceds IRI',
		faultFrom: (sourceText) => sourceText.replace('<code>https://w3id.org/CEDStandards/terms/P001469</code>', '<code>https://example.org/terms/P001469</code>'), refusalPatternList: [/category|P001469/, /namespace|Table 11/i],
	},
]);

const temporaryDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'test-scdForge-'));
const cloneJson = (candidate) => JSON.parse(JSON.stringify(candidate));
const missingBundleFileList = REQUIRED_BUNDLE_FILE_LIST.filter((relativePath) => !fs.existsSync(path.join(BUNDLE_DIR, relativePath)));
const isBundlePresent = missingBundleFileList.length === 0;
const absenceText = `not checked: forges/scd is not built (${missingBundleFileList.slice(0, 3).join(', ')}${missingBundleFileList.length > 3 ? ', …' : ''} absent; P1 builds it)`;

// failAbsent — the bundle is absent, so each named expectation fails by its own name, never silently and never by a crash
const failAbsent = (labelList, reasonText = absenceText) => labelList.forEach((oneLabel) => harness.ok(oneLabel, false, reasonText));

const forgeOf = ({ sourcePath }, callback) => require(path.join(BUNDLE_DIR, 'forgeScd'))({ embedder: null }).forge({ sourcePath, owner: 'test', skipEmbedding: true }, callback);
const nodeByStableIdFrom = (forgeResult) => forgeResult.nodes.reduce((byStableId, oneNode) => ({ ...byStableId, [oneNode.stableId]: oneNode }), {});

// fixtureSnapshotFrom — a copy of snapshot 01 with the source text faulted and SHA256SUMS rewritten to match
const fixtureSnapshotFrom = ({ fixtureName, faultFrom }) => {
	// under standardSourceData/01, so the snapshot key resolves to profile 01 exactly as for the real snapshot (P1 AMENDMENT 1 item 1)
	const fixtureDirPath = path.join(temporaryDirPath, fixtureName, 'standardSourceData', '01');
	fs.cpSync(SNAPSHOT_DIR, fixtureDirPath, { recursive: true });
	const sourcePath = path.join(fixtureDirPath, SOURCE_FILE_NAME);
	const originalText = fs.readFileSync(sourcePath, 'utf8');
	const faultedText = faultFrom(originalText);
	fs.writeFileSync(sourcePath, faultedText);
	const sumsPath = path.join(fixtureDirPath, 'SHA256SUMS');
	const faultedSha = crypto.createHash('sha256').update(faultedText).digest('hex');
	fs.writeFileSync(sumsPath, fs.readFileSync(sumsPath, 'utf8').replace(SOURCE_SHA256, faultedSha));
	return { sourcePath, isFaulted: faultedText !== originalText };
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	harness.section('(a) the bundle: files, descriptor, snapshot integrity');
	REQUIRED_BUNDLE_FILE_LIST.forEach((relativePath) => harness.ok(`a_file ${relativePath} exists`, fs.existsSync(path.join(BUNDLE_DIR, relativePath)), 'absent: P1 builds it'));
	const descriptorPath = path.join(BUNDLE_DIR, 'parserDescriptor.ini');
	const descriptorText = fs.existsSync(descriptorPath) ? fs.readFileSync(descriptorPath, 'utf8') : '';
	harness.ok('a_descriptor carries the [parserDescriptor] header and the five keys', /^\[parserDescriptor\]$/m.test(descriptorText) && REQUIRED_DESCRIPTOR_LINE_LIST.every((oneLine) => descriptorText.split('\n').indexOf(oneLine) !== -1), descriptorText === '' ? 'parserDescriptor.ini absent' : descriptorText.slice(0, 200));
	const sourcePath = path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME);
	const sourceSha = fs.existsSync(sourcePath) ? crypto.createHash('sha256').update(fs.readFileSync(sourcePath)).digest('hex') : 'absent';
	harness.equal('a_snapshot the source is scd-staging 439f092f byte for byte', sourceSha, SOURCE_SHA256);
	const licencePath = path.join(SNAPSHOT_DIR, 'LICENSE');
	harness.match('a_snapshot LICENSE is Apache 2.0', fs.existsSync(licencePath) ? fs.readFileSync(licencePath, 'utf8').slice(0, 200) : 'absent', /Apache License\s+Version 2\.0/);
	next('', args);
});

const FORGE_LABEL_LIST = Object.freeze([
	'b_forge over snapshot 01 succeeds', 'b_metadata version is the working draft label, from the provenance file', 'b_count node count by role',
	'b_count properties per class', 'b_identity every stableId matches the identity pattern', 'b_identity every node carries _source SCD',
	'c_terms termNamespace counts over Tables 12 to 20', 'c_terms the 6 id Properties carry no termIri', 'c_terms the reused terms carry termIri and termNamespace verbatim, and no node a derived termCurie',
	'c_terms the option values of each Option Set', 'c_terms the method scheme stays in its annotation, verbatim; no schemeIri is derived', 'd_errata verbatim cells and the D1 stamp',
]);
taskList.push((args, next) => {
	harness.section('(b) the forge over snapshot 01: counts and identity;  (c) the Clause 8 terms;  (d) errata');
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
		harness.ok(FORGE_LABEL_LIST[1], /working draft/.test(forgeResult.metadata.version) && /439f092f/.test(forgeResult.metadata.version) && forgeResult.metadata.versionSource === 'provenance-file', JSON.stringify({ version: forgeResult.metadata.version, versionSource: forgeResult.metadata.versionSource }));
		const countByRole = forgeResult.nodes.reduce((byRole, oneNode) => ({ ...byRole, [oneNode.role]: (byRole[oneNode.role] || 0) + 1 }), {});
		harness.equal(FORGE_LABEL_LIST[2], JSON.stringify(Object.keys(countByRole).sort().map((oneRole) => [oneRole, countByRole[oneRole]])), JSON.stringify(Object.keys(EXPECTED_NODE_COUNT_BY_ROLE).sort().map((oneRole) => [oneRole, EXPECTED_NODE_COUNT_BY_ROLE[oneRole]])));
		const propertyCountByClass = forgeResult.nodes.filter((oneNode) => oneNode.role === 'DmeProperty').reduce((byClass, oneNode) => {
			const className = oneNode.stableId.split('/')[0].replace(/^scd:/, '');
			return { ...byClass, [className]: (byClass[className] || 0) + 1 };
		}, {});
		harness.equal(FORGE_LABEL_LIST[3], JSON.stringify(Object.keys(propertyCountByClass).sort().map((oneClass) => [oneClass, propertyCountByClass[oneClass]])), JSON.stringify(Object.keys(EXPECTED_PROPERTY_COUNT_BY_CLASS).sort().map((oneClass) => [oneClass, EXPECTED_PROPERTY_COUNT_BY_CLASS[oneClass]])));
		const unpatternedList = forgeResult.nodes.filter((oneNode) => !STABLE_ID_PATTERN.test(oneNode.stableId)).map((oneNode) => oneNode.stableId);
		harness.ok(FORGE_LABEL_LIST[4], unpatternedList.length === 0, unpatternedList.slice(0, 5).join(', '));
		harness.ok(FORGE_LABEL_LIST[5], forgeResult.nodes.every((oneNode) => oneNode.properties._source === 'SCD'), 'a node without _source SCD');

		const termBearingList = forgeResult.nodes.filter((oneNode) => oneNode.properties.termIri !== undefined);
		const namespaceCount = termBearingList.reduce((byNamespace, oneNode) => ({ ...byNamespace, [oneNode.properties.termNamespace]: (byNamespace[oneNode.properties.termNamespace] || 0) + 1 }), {});
		harness.equal(FORGE_LABEL_LIST[6], JSON.stringify(Object.keys(namespaceCount).sort().map((oneNamespace) => [oneNamespace, namespaceCount[oneNamespace]])), JSON.stringify(Object.keys(EXPECTED_TERM_NAMESPACE_COUNT).sort().map((oneNamespace) => [oneNamespace, EXPECTED_TERM_NAMESPACE_COUNT[oneNamespace]])));
		const idPropertyList = forgeResult.nodes.filter((oneNode) => oneNode.role === 'DmeProperty' && /\/id$/.test(oneNode.stableId));
		harness.ok(FORGE_LABEL_LIST[7], idPropertyList.length === EXPECTED_ID_PROPERTY_COUNT && idPropertyList.every((oneNode) => !('termIri' in oneNode.properties)), JSON.stringify(idPropertyList.map((oneNode) => [oneNode.stableId, oneNode.properties.termIri])));
		const nodeByStableId = nodeByStableIdFrom(forgeResult);
		const wrongTermList = EXPECTED_REUSED_TERM_LIST.filter(([stableId, termIri, termNamespace]) => !nodeByStableId[stableId] || nodeByStableId[stableId].properties.termIri !== termIri || nodeByStableId[stableId].properties.termNamespace !== termNamespace);
		const curieBearingList = forgeResult.nodes.filter((oneNode) => oneNode.properties.termCurie !== undefined).map((oneNode) => oneNode.stableId);
		harness.ok(FORGE_LABEL_LIST[8], wrongTermList.length === 0 && curieBearingList.length === 0, JSON.stringify({ wrongTermList: wrongTermList.map(([stableId]) => [stableId, nodeByStableId[stableId] ? [nodeByStableId[stableId].properties.termIri, nodeByStableId[stableId].properties.termNamespace] : 'absent']), curieBearingList }));
		const valueNameListBySet = forgeResult.nodes.filter((oneNode) => oneNode.role === 'DmeOptionValue').reduce((bySet, oneNode) => {
			const setStableId = oneNode.stableId.replace(/\/[^/]+$/, '');
			return { ...bySet, [setStableId]: (bySet[setStableId] || []).concat([oneNode.properties.name]).sort() };
		}, {});
		harness.equal(FORGE_LABEL_LIST[9], JSON.stringify(valueNameListBySet, Object.keys(valueNameListBySet).sort()), JSON.stringify(EXPECTED_OPTION_VALUE_NAME_LIST_BY_SET, Object.keys(EXPECTED_OPTION_VALUE_NAME_LIST_BY_SET).sort()));
		const methodSet = nodeByStableId['scd:Rubric/method/vocab'];
		const automatedValue = nodeByStableId['scd:Rubric/method/vocab/automated'];
		harness.ok(FORGE_LABEL_LIST[10], methodSet !== undefined && methodSet.properties.schemeIri === undefined && automatedValue !== undefined && automatedValue.properties.scdAnnotation === EXPECTED_METHOD_SCHEME_ANNOTATION, JSON.stringify({ schemeIri: methodSet && methodSet.properties.schemeIri, scdAnnotation: automatedValue && automatedValue.properties.scdAnnotation }));
		const wrongCellList = EXPECTED_VERBATIM_CELL_LIST.filter((oneCell) => !nodeByStableId[oneCell.stableId] || nodeByStableId[oneCell.stableId].properties[oneCell.propertyName] !== oneCell.expected);
		harness.ok(FORGE_LABEL_LIST[11], wrongCellList.length === 0, JSON.stringify(wrongCellList.map((oneCell) => [oneCell.why, oneCell.stableId, oneCell.propertyName, nodeByStableId[oneCell.stableId] ? nodeByStableId[oneCell.stableId].properties[oneCell.propertyName] : 'absent'])));
		next('', { ...args, forgeResult });
	});
});

taskList.push((args, next) => {
	harness.section('(e) the refusals, each fixture refused BY NAME');
	if (!isBundlePresent) {
		failAbsent(REFUSAL_FIXTURE_LIST.map((oneFixture) => `e_refusal ${oneFixture.fixtureName}: ${oneFixture.why}`));
		next('', args);
		return;
	}
	const fixtureTaskList = new taskListPlus();
	REFUSAL_FIXTURE_LIST.forEach((oneFixture) => fixtureTaskList.push((fixtureArgs, fixtureNext) => {
		const { sourcePath, isFaulted } = fixtureSnapshotFrom(oneFixture);
		harness.ok(`e_fixture ${oneFixture.fixtureName} actually changed the source`, isFaulted, 'the fault pattern no longer matches the source: fix the fixture, not the forge');
		forgeOf({ sourcePath }, (forgeError) => {
			const refusalText = String(forgeError || '');
			harness.ok(`e_refusal ${oneFixture.fixtureName}: ${oneFixture.why}`, refusalText !== '' && oneFixture.refusalPatternList.every((onePattern) => onePattern.test(refusalText)), refusalText === '' ? 'the forge ACCEPTED the faulted source' : refusalText.slice(0, 300));
			fixtureNext('', fixtureArgs);
		});
	}));
	pipeRunner(fixtureTaskList.getList(), {}, () => next('', args));
});

const DETERMINISM_LABEL = 'f_determinism two forges of snapshot 01 are byte-identical';
taskList.push((args, next) => {
	harness.section('(f) determinism');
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

const ROUND_TRIP_LABEL_LIST = Object.freeze([
	'g_roundTrip clean: invented 0, lost 0', 'g_roundTrip twin observed RED: a dropped termIri is lost', 'g_roundTrip twin observed RED: a phantom Property is invented (now refused as an orphan)',
]);
const verdictOverDouble = ({ forgeResult, outputName }, callback) => {
	const outputPath = path.join(temporaryDirPath, outputName);
	fs.mkdirSync(outputPath, { recursive: true });
	require(path.join(BUNDLE_DIR, 'roundTripValidator')).validateWithReader({ reader: roundTripHarness.graphDoubleFrom({ forgeResult }), snapshotPath: SNAPSHOT_DIR, outputPath, graphIdentity: { containerName: 'graphDouble' } }, callback);
};
taskList.push((args, next) => {
	harness.section('(g) the round trip over the graph double, and its two RED twins');
	if (!args.forgeResult) {
		failAbsent(ROUND_TRIP_LABEL_LIST, isBundlePresent ? 'not checked: no forge result (see b_forge)' : absenceText);
		next('', args);
		return;
	}
	verdictOverDouble({ forgeResult: args.forgeResult, outputName: 'clean' }, (verdictError, verdict) => {
		harness.ok(ROUND_TRIP_LABEL_LIST[0], !verdictError && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0, verdictError || JSON.stringify({ roundTripClean: verdict.roundTripClean, inventedTotal: verdict.inventedTotal, lostTotal: verdict.lostTotal }));
		const droppedResult = cloneJson({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges });
		delete droppedResult.nodes.find((oneNode) => oneNode.stableId === 'scd:RubricCriterionLevel/score').properties.termIri;
		verdictOverDouble({ forgeResult: droppedResult, outputName: 'dropped' }, (droppedError, droppedVerdict) => {
			harness.ok(ROUND_TRIP_LABEL_LIST[1], !droppedError && droppedVerdict.lostTotal > 0, droppedError || `lost ${droppedVerdict.lostTotal}`);
			const inventedResult = cloneJson({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges });
			const templateNode = inventedResult.nodes.find((oneNode) => oneNode.stableId === 'scd:Rubric/name');
			inventedResult.nodes.push({ ...cloneJson(templateNode), stableId: 'scd:Rubric/phantomProperty', properties: { ...cloneJson(templateNode.properties), name: 'phantomProperty' } });
			verdictOverDouble({ forgeResult: inventedResult, outputName: 'invented' }, (inventedError, inventedVerdict) => {
				// P1 AMENDMENT 2: an edgeless phantom is now refused as an orphan (an emission fault), before any statement count
				harness.ok(ROUND_TRIP_LABEL_LIST[2], (inventedError !== '' && inventedError !== null && /phantomProperty.*HAS_PROPERTY owner/.test(String(inventedError))) || (!inventedError && inventedVerdict.inventedTotal > 0), inventedError || `invented ${inventedVerdict.inventedTotal}`);
				next('', args);
			});
		});
	});
});

// (h) the errata, both directions (P1 addition; supervisor ruling 2026-11-30): with an erratum REMOVED from the profile the strict loader
// refuses the real source, naming the table; with the source REPAIRED where an erratum declares a defect, the loader refuses, naming the
// erratum (self-retiring). Driven through the loader's profile-injected form, the same module the forge uses.
const ERRATUM_REMOVED_LIST = Object.freeze([
	{ erratumId: 'D1', refusalPattern: /Table 9 line 496 \(row '5\.6\.7'\) has 5 cells where the header has 6/ },
	{ erratumId: 'D2', refusalPattern: /Table 7 line 431 \(row 'automated'\) has 2 cells where the header has 4/ },
	{ erratumId: 'M1', refusalPattern: /Table 1's markup lines are/ },
	{ erratumId: 'M2', refusalPattern: /Table 6 has 1 blank line\(s\) inside it where 0 is declared/ },
]);
const SOURCE_REPAIRED_LIST = Object.freeze([
	{ erratumId: 'D1', repairFrom: (sourceText) => sourceText.replace('See NOTE 5. </td><td>O</td>', 'See NOTE 5. </td><td>CompetencyDefinition</td><td>O</td>'), refusalPattern: /erratum D1 declares Table 9 row '5\.6\.7' has 5 cells, but it has 6: if upstream repaired it, retire the erratum/ },
	{ erratumId: 'M1', repairFrom: (sourceText) => sourceText.replace('<tr><td>5.6</td><td>RubricCriterionLevel</td><td>A resource that defines a degree or level of competence.</td></tr>\n</table>', '<tr><td>5.6</td><td>RubricCriterionLevel</td><td>A resource that defines a degree or level of competence.</td></tr>\n</tbody>\n</table>'), refusalPattern: /Table 1's markup lines are .*retire the erratum/ },
	{ erratumId: 'D3', repairFrom: (sourceText) => sourceText.replace('<td>O</td><td>0.1*</td>', '<td>O</td><td>0..1</td>'), refusalPattern: /erratum D3 declares Table 2 row '5\.1\.8' Card\. is "0\.1\*", which the source no longer says: retire the erratum/ },
	// P1 AMENDMENT 1 item 6: a D8 row whose Clause 8 Description is made to equal its Clause 5 definition retires the erratum
	{ erratumId: 'D8', repairFrom: (sourceText) => sourceText.replace(/(Table 14—[\s\S]*?<tr><td>hasRubric<\/td><td><code>[^<]*<\/code><\/td><td>scd<\/td><td>)A rubric that when executed, will grant a level of competence or a grade\./, '$1List of all rubrics associated with this Framework'), refusalPattern: /erratum D8 declares Table 14 'hasRubric' Description differs from Table 3, but the two now agree: retire the erratum/ },
]);
const ERRATA_LABEL_LIST = Object.freeze(ERRATUM_REMOVED_LIST.map((oneCase) => `h_erratumRemoved ${oneCase.erratumId}: the strict loader refuses the real source`)
	.concat(SOURCE_REPAIRED_LIST.map((oneCase) => `h_sourceRepaired ${oneCase.erratumId}: the stale erratum is refused (self-retiring)`)));
taskList.push((args, next) => {
	harness.section('(h) the errata both ways: removed from the profile, and outlived by a repaired source');
	if (!isBundlePresent) {
		failAbsent(ERRATA_LABEL_LIST);
		next('', args);
		return;
	}
	const scdTableLoader = require(path.join(BUNDLE_DIR, 'lib', 'scdTableLoader'));
	const declaredProfile = require(path.join(BUNDLE_DIR, 'lib', 'sourceProfile', '01.json'));
	const declaredLoader = scdTableLoader.loaderFor({ sourceProfile: declaredProfile });
	const realSourceText = fs.readFileSync(path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME), 'utf8');
	const profileWithout = (erratumId) => ({
		...cloneJson(declaredProfile),
		rowShapeErratumList: declaredProfile.rowShapeErratumList.filter((oneErratum) => oneErratum.erratumId !== erratumId),
		cellTextErratumList: declaredProfile.cellTextErratumList.filter((oneErratum) => oneErratum.erratumId !== erratumId),
		tableShapeErratumList: declaredProfile.tableShapeErratumList.filter((oneErratum) => oneErratum.erratumId !== erratumId),
	});
	harness.ok('h_control the declared profile reads the real source', declaredLoader.readTables({ sourceText: realSourceText }).refusalText === undefined, declaredLoader.readTables({ sourceText: realSourceText }).refusalText);
	ERRATUM_REMOVED_LIST.forEach((oneCase, caseIndex) => {
		const verdict = scdTableLoader.loaderFor({ sourceProfile: profileWithout(oneCase.erratumId) }).readTables({ sourceText: realSourceText });
		harness.ok(ERRATA_LABEL_LIST[caseIndex], verdict.refusalText !== undefined && oneCase.refusalPattern.test(verdict.refusalText), verdict.refusalText === undefined ? 'ACCEPTED without the erratum' : verdict.refusalText);
	});
	SOURCE_REPAIRED_LIST.forEach((oneCase, caseIndex) => {
		const repairedText = oneCase.repairFrom(realSourceText);
		const verdict = declaredLoader.readTables({ sourceText: repairedText });
		harness.ok(ERRATA_LABEL_LIST[ERRATUM_REMOVED_LIST.length + caseIndex], repairedText !== realSourceText && verdict.refusalText !== undefined && oneCase.refusalPattern.test(verdict.refusalText), repairedText === realSourceText ? 'the repair pattern no longer matches the source: fix the fixture' : (verdict.refusalText === undefined ? 'ACCEPTED the repaired source' : verdict.refusalText));
	});
	next('', args);
});

// (i) AMENDMENT 1 (P1, after critique pass 1): the errata census, the NOTEs, no forge-authored values, the namespace nodes
const AMENDMENT_LABEL_LIST = Object.freeze([
	'i_census every empty normative cell is a pinned D4 erratum (25: 23 Range Includes, 2 Ord.)',
	'i_census the 12 Clause 5 / Clause 8 definition mismatches are stamped D8',
	'i_census D6 is pinned on both cells: an Ord. fix alone retires it',
	'i_census an undeclared empty normative cell is refused',
	'i_census an undeclared definition mismatch is refused (D8 removed)',
	'i_notes every definition that says See NOTE carries those NOTEs verbatim',
	'i_notes competencyStatement carries NOTE 3 and NOTE 4 of Table 2',
	'i_authored no Option Value carries a clauseRef; each Option Set carries the heading its table sits under',
	'i_namespace 8 namespace nodes carry Table 11 verbatim, and 100 terms REFERENCE theirs (locator termNamespace)',
]);
taskList.push((args, next) => {
	harness.section('(i) AMENDMENT 1: census, NOTEs, nothing authored, namespace nodes');
	if (!args.forgeResult) {
		failAbsent(AMENDMENT_LABEL_LIST, isBundlePresent ? 'not checked: no forge result (see b_forge)' : absenceText);
		next('', args);
		return;
	}
	const { nodes, edges } = args.forgeResult;
	const nodeByStableId = nodeByStableIdFrom(args.forgeResult);
	const stampedList = (erratumId) => nodes.filter((oneNode) => String(oneNode.properties.sourceErratum || '').split(',').indexOf(erratumId) !== -1);
	const emptyNormativeList = nodes.filter((oneNode) => oneNode.role === 'DmeProperty' && ['rangeIncludes', 'ordinality', 'cardinality'].some((propertyName) => oneNode.properties[propertyName] === ''));
	harness.ok(AMENDMENT_LABEL_LIST[0], emptyNormativeList.length === 25 && emptyNormativeList.every((oneNode) => stampedList('D4').indexOf(oneNode) !== -1) && stampedList('D4').length === 25, `${emptyNormativeList.length} empty, ${stampedList('D4').length} stamped D4`);
	harness.equal(AMENDMENT_LABEL_LIST[1], stampedList('D8').length, 12);
	const scdTableLoader = require(path.join(BUNDLE_DIR, 'lib', 'scdTableLoader'));
	const declaredProfile = require(path.join(BUNDLE_DIR, 'lib', 'sourceProfile', '01.json'));
	const realSourceText = fs.readFileSync(path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME), 'utf8');
	const ordFixedText = realSourceText.replace('<tr><td>5.1.3</td><td>competencyLevel</td><td>Resource identifying a level of competence or grade that is achieved in the referenced Rubric by this CompetencyDefinition.</td><td>RubricCriterionLevel</td><td>O</td>', '<tr><td>5.1.3</td><td>competencyLevel</td><td>Resource identifying a level of competence or grade that is achieved in the referenced Rubric by this CompetencyDefinition.</td><td>RubricCriterionLevel</td><td>M</td>');
	const ordFixedVerdict = scdTableLoader.loaderFor({ sourceProfile: declaredProfile }).readTables({ sourceText: ordFixedText });
	harness.ok(AMENDMENT_LABEL_LIST[2], ordFixedText !== realSourceText && /erratum D6 declares Table 2 row '5\.1\.3' Ord\. is "O", which the source no longer says: retire the erratum/.test(ordFixedVerdict.refusalText || ''), ordFixedText === realSourceText ? 'the fix pattern no longer matches the source' : (ordFixedVerdict.refusalText || 'ACCEPTED'));
	const withoutOnePin = { ...cloneJson(declaredProfile), cellTextErratumList: declaredProfile.cellTextErratumList.filter((onePin) => !(onePin.erratumId === 'D4' && onePin.tableNumber === 6 && onePin.rowFirstCell === '5.4.6')) };
	const emptyVerdict = scdTableLoader.loaderFor({ sourceProfile: withoutOnePin }).readTables({ sourceText: realSourceText });
	harness.ok(AMENDMENT_LABEL_LIST[3], /Table 6 line \d+ \(row '5\.4\.6'\) has an empty normative cell no D4 pin declares/.test(emptyVerdict.refusalText || ''), emptyVerdict.refusalText || 'ACCEPTED');
	const withoutD8 = { ...cloneJson(declaredProfile), definitionMismatchErratumList: declaredProfile.definitionMismatchErratumList.filter((oneEntry) => !(oneEntry.tableNumber === 14 && oneEntry.alias === 'hasRubric')) };
	const mismatchVerdict = scdTableLoader.loaderFor({ sourceProfile: withoutD8 }).readTables({ sourceText: realSourceText });
	harness.ok(AMENDMENT_LABEL_LIST[4], /Table 14 'hasRubric': its Description is not its Clause 5 definition \(Table 3\)/.test(mismatchVerdict.refusalText || ''), mismatchVerdict.refusalText || 'ACCEPTED');
	const referringList = nodes.filter((oneNode) => /See NOTE \d+/.test(oneNode.properties.description || ''));
	const unansweredList = referringList.filter((oneNode) => [...oneNode.properties.description.match(/See (NOTE \d+(?: and NOTE \d+)*)/)[1].matchAll(/NOTE (\d+)/g)].some((noteMatch) => !new RegExp(`(^|\\n)NOTE ${noteMatch[1]}—.+`).test(oneNode.properties.referencedNotes || '')));
	harness.ok(AMENDMENT_LABEL_LIST[5], referringList.length === 42 && unansweredList.length === 0, `${referringList.length} definitions refer to a NOTE; unanswered: ${unansweredList.map((oneNode) => oneNode.stableId).join(', ')}`);
	const statementNode = nodeByStableId['scd:CompetencyDefinition/competencyStatement'];
	harness.equal(AMENDMENT_LABEL_LIST[6], statementNode && statementNode.properties.referencedNotes, 'NOTE 3—This property is an unstructured, literal text of the CompetencyDefinition.\nNOTE 4—The data value may be expressed in multiple languages with no more than one instance per language.');
	const valueClauseRefList = nodes.filter((oneNode) => oneNode.role === 'DmeOptionValue' && oneNode.properties.clauseRef !== undefined).map((oneNode) => oneNode.stableId);
	const headingBySet = nodes.filter((oneNode) => oneNode.role === 'DmeOptionSet').reduce((bySet, oneNode) => ({ ...bySet, [oneNode.stableId]: oneNode.properties.sectionHeading }), {});
	harness.ok(AMENDMENT_LABEL_LIST[7], valueClauseRefList.length === 0 && headingBySet['scd:ResourceAssociation/associationType/vocab'] === '5.3.1 Controlled vocabulary for ResourceAssociation Type' && headingBySet['scd:Rubric/method/vocab'] === '5.4 Rubric', JSON.stringify({ valueClauseRefList, headingBySet }));
	const namespaceNodeList = nodes.filter((oneNode) => oneNode.role === 'DmeSupport');
	const namespaceEdgeList = edges.filter((oneEdge) => oneEdge.type === 'REFERENCES' && oneEdge.properties.locator === 'termNamespace');
	const cedsNode = nodeByStableId['scd:namespace:ceds'];
	harness.ok(AMENDMENT_LABEL_LIST[8], namespaceNodeList.length === 8 && namespaceEdgeList.length === 100 && cedsNode !== undefined && cedsNode.properties.namespaceIri === 'https://w3id.org/CEDStandards/terms/' && cedsNode.properties.namespaceStandard === 'Common Education Data Standards (CEDS) Ontology', JSON.stringify({ namespaceNodeCount: namespaceNodeList.length, namespaceEdgeCount: namespaceEdgeList.length, ceds: cedsNode && cedsNode.properties.namespaceIri }));
	next('', args);
});

// (j) AMENDMENT 2 (critique pass 2): the round trip accounts for NODES and every PROPERTY, NOTEs by node, pinned omissions; the
// critic's measured faults, each a RED twin. A twin is red when the emitter faults (named) or the verdict is not clean.
const EXPECTED_OMISSION_COUNT_BY_KIND = Object.freeze({ suitableNamespaceTable: 68, tableCaption: 18, unreferencedNote: 14 });
const graphFaultTwinList = Object.freeze([
	{ twinName: 'g1_copiedPropertyWithEdges', redPattern: /both claim source row T2\|5\.1\.1|not the identity rule/, mutate: (graph) => {
		const original = graph.nodes.find((oneNode) => oneNode.stableId === 'scd:CompetencyDefinition/competencyStatement');
		const copyStableId = `${original.stableId}Invented`;
		graph.nodes.push({ ...cloneJson(original), stableId: copyStableId, properties: { ...cloneJson(original.properties), _id: copyStableId, scdStableId: copyStableId } });
		graph.edges.filter((oneEdge) => oneEdge.toRef.id === original.stableId || oneEdge.fromRef.id === original.stableId).forEach((oneEdge) => graph.edges.push({ ...cloneJson(oneEdge), toRef: oneEdge.toRef.id === original.stableId ? { ...oneEdge.toRef, id: copyStableId } : oneEdge.toRef, fromRef: oneEdge.fromRef.id === original.stableId ? { ...oneEdge.fromRef, id: copyStableId } : oneEdge.fromRef }));
	} },
	{ twinName: 'g1b_copiedPropertyOrphan', redPattern: /has 0 HAS_PROPERTY owner\(s\)/, mutate: (graph) => {
		const original = graph.nodes.find((oneNode) => oneNode.stableId === 'scd:CompetencyDefinition/competencyStatement');
		graph.nodes.push({ ...cloneJson(original), stableId: `${original.stableId}Orphan`, properties: { ...cloneJson(original.properties), _id: `${original.stableId}Orphan`, scdStableId: `${original.stableId}Orphan` } });
	} },
	{ twinName: 'g1c_copiedOptionValueWithEdges', redPattern: /both claim source row T7\|manual|not the identity rule/, mutate: (graph) => {
		const original = graph.nodes.find((oneNode) => oneNode.stableId === 'scd:Rubric/method/vocab/manual');
		const copyStableId = 'scd:Rubric/method/vocab/manualInvented';
		graph.nodes.push({ ...cloneJson(original), stableId: copyStableId, properties: { ...cloneJson(original.properties), _id: copyStableId, scdStableId: copyStableId } });
		graph.edges.filter((oneEdge) => oneEdge.toRef.id === original.stableId || oneEdge.fromRef.id === original.stableId).forEach((oneEdge) => graph.edges.push({ ...cloneJson(oneEdge), toRef: oneEdge.toRef.id === original.stableId ? { ...oneEdge.toRef, id: copyStableId } : oneEdge.toRef, fromRef: oneEdge.fromRef.id === original.stableId ? { ...oneEdge.fromRef, id: copyStableId } : oneEdge.fromRef }));
	} },
	{ twinName: 'g1d_secondNodeForOneRow', redPattern: /both claim source row T2\|5\.1\.1/, mutate: (graph) => {
		// a second node for row 5.1.1 whose stableId FOLLOWS the identity rule (renamed alias): only one-row-one-node catches it
		const original = graph.nodes.find((oneNode) => oneNode.stableId === 'scd:CompetencyDefinition/competencyStatement');
		const copyStableId = 'scd:CompetencyDefinition/competencyStatementTwo';
		graph.nodes.push({ ...cloneJson(original), stableId: copyStableId, properties: { ...cloneJson(original.properties), _id: copyStableId, scdStableId: copyStableId, name: 'competencyStatementTwo', path: 'CompetencyDefinition.competencyStatementTwo' } });
		graph.edges.filter((oneEdge) => oneEdge.toRef.id === original.stableId || oneEdge.fromRef.id === original.stableId).forEach((oneEdge) => graph.edges.push({ ...cloneJson(oneEdge), toRef: oneEdge.toRef.id === original.stableId ? { ...oneEdge.toRef, id: copyStableId } : oneEdge.toRef, fromRef: oneEdge.fromRef.id === original.stableId ? { ...oneEdge.fromRef, id: copyStableId } : oneEdge.fromRef }));
	} },
	{ twinName: 'g1e_stableIdOffTheRule', redPattern: /is not the identity rule's 'scd:Rubric\/name'/, mutate: (graph) => {
		// one node re-keyed to a stableId the rule does not give its owner and name; its edges follow it, so nothing else changes
		const original = graph.nodes.find((oneNode) => oneNode.stableId === 'scd:Rubric/name');
		const newStableId = 'scd:Rubric/title';
		graph.edges.forEach((oneEdge) => { if (oneEdge.toRef.id === original.stableId) { oneEdge.toRef.id = newStableId; } if (oneEdge.fromRef.id === original.stableId) { oneEdge.fromRef.id = newStableId; } });
		original.stableId = newStableId;
		original.properties._id = newStableId;
		original.properties.scdStableId = newStableId;
	} },
	{ twinName: 'g7_duplicatedReferencesEdge', redPattern: /appears 2 times/, mutate: (graph) => { graph.edges.push(cloneJson(graph.edges.find((oneEdge) => oneEdge.type === 'REFERENCES'))); } },
	{ twinName: 'g8_duplicatedHasPropertyEdge', redPattern: /appears 2 times|2 HAS_PROPERTY owner/, mutate: (graph) => { graph.edges.push(cloneJson(graph.edges.find((oneEdge) => oneEdge.type === 'HAS_PROPERTY'))); } },
	// AMENDMENT 3 (critique pass 2b)
	{ twinName: 'r1_secondRootNode', redPattern: /holds 2 DmeStandardRoot nodes/, mutate: (graph) => { const rootNode = graph.nodes.find((oneNode) => oneNode.role === 'DmeStandardRoot'); graph.nodes.push({ ...cloneJson(rootNode), stableId: 'scd:root2', properties: { ...cloneJson(rootNode.properties), _id: 'scd:root2', scdStableId: 'scd:root2' } }); } },
	{ twinName: 'r2_sourceChangedOnANode', redPattern: /carries _source "CTDLASN", not 'SCD'/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd:RubricCriterion/category').properties._source = 'CTDLASN'; } },
	{ twinName: 'r3_edgeProvenanceTierChanged', redPattern: /carries provenanceTier "spec-authoritative", where its type declares "structural"/, mutate: (graph) => { graph.edges.find((oneEdge) => oneEdge.type === 'HAS_PROPERTY').properties.provenanceTier = 'spec-authoritative'; } },
	{ twinName: 'r3b_edgePropertyAdded', redPattern: /carries predicate "exactMatch", where its type declares undefined/, mutate: (graph) => { graph.edges.find((oneEdge) => oneEdge.type === 'REFERENCES').properties.predicate = 'exactMatch'; } },
	{ twinName: 'f16_termCurieReturns', redPattern: /does not account for: 'termCurie'/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd:CompetencyDefinition/competencyStatement').properties.termCurie = 'ceasn:competencyText'; } },
	{ twinName: 'f27_crossRefsFilled', redPattern: /declares no cross-reference/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd:RubricCriterion/category').properties.crossRefs = JSON.stringify([{ system: 'ceds', id: 'P001469', raw: 'ceds:P001469', locator: 'termIri' }]); } },
	{ twinName: 'f23_clauseRefAuthoredOnOptionValue', redPattern: /does not account for: 'clauseRef'/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd:ResourceAssociation/associationType/vocab/hasPart').properties.clauseRef = '5.3.1'; } },
	{ twinName: 'f17_sourceErratumRemoved', redPattern: null, mutate: (graph) => { delete graph.nodes.find((oneNode) => oneNode.stableId === 'scd:RubricCriterionLevel/isCompetencyDefinition').properties.sourceErratum; } },
	{ twinName: 'f18_falseErratumStamped', redPattern: null, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd:CompetencyDefinition/name').properties.sourceErratum = 'D9'; } },
	{ twinName: 'f4a_noteRemovedFromOneNode', redPattern: null, mutate: (graph) => { const oneNode = graph.nodes.find((candidate) => candidate.stableId === 'scd:CompetencyDefinition/competencyStatement'); oneNode.properties.referencedNotes = oneNode.properties.referencedNotes.split('\n').filter((noteLine) => !noteLine.startsWith('NOTE 4—')).join('\n'); } },
	{ twinName: 'f4b_uncitedNoteAttached', redPattern: null, mutate: (graph) => { const oneNode = graph.nodes.find((candidate) => candidate.stableId === 'scd:CompetencyDefinition/competencyStatement'); oneNode.properties.referencedNotes = `${oneNode.properties.referencedNotes}\nNOTE 14—A referenceCode is only useful if the catalog itself is known.  This property allows that connection to take place. `; } },
	{ twinName: 'f4c_omittedNoteAttached', redPattern: null, mutate: (graph) => { graph.nodes.find((candidate) => candidate.stableId === 'scd:CompetencyDefinition/id').properties.referencedNotes = 'NOTE 1—The controlled vocabulary terms in Table 5 can be used in expressing either direct associations (i.e., as properties) or indirect associations using the ResourceAssociation (i.e., as concepts).'; } },
	{ twinName: 'f26_parentIdChanged', redPattern: /has parentId/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd:Rubric/name').properties.parentId = 'scd:CompetencyDefinition'; } },
	{ twinName: 'f30_pathChanged', redPattern: /has path/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd:Rubric/name').properties.path = 'Rubric.title'; } },
	// odite/p1fix: labels are a SET; a materialized graph returns them in its own order and adds the replay block label (found by DEV_scdLook)
	{ twinName: 'k1_labelsShuffledPlusStandardBase_isClean', expectClean: true, mutate: (graph) => { graph.nodes.filter((oneNode) => oneNode.role !== 'DmeStandardRoot').forEach((oneNode) => { oneNode.labels = [oneNode.labels[2], oneNode.labels[0], 'StandardBase', oneNode.labels[1]]; }); } },
	// odite DR gate 6 (2026-12-01): a citation's bridge stamps its pair-scoped scaffold label (graph-contract BRIDGE_PAIR_LABEL_PATTERN_SOURCE,
	// stripped at finish) on the cited SCD node, and the round-trip stage runs before finish; a label outside that grammar still faults
	{ twinName: 'k3_bridgePairLabelOnCitedNode_isClean', expectClean: true, mutate: (graph) => { const oneNode = graph.nodes.find((candidate) => candidate.stableId === 'scd:CompetencyDefinition'); oneNode.labels = oneNode.labels.concat(['StandardBase', 'BridgedRelation_USECASE_SCD']); } },
	{ twinName: 'k4_malformedBridgeLabel', redPattern: /has labels .*"BridgedRelation_usecase_scd"/, mutate: (graph) => { const oneNode = graph.nodes.find((candidate) => candidate.stableId === 'scd:CompetencyDefinition'); oneNode.labels = oneNode.labels.concat(['BridgedRelation_usecase_scd']); } },
	{ twinName: 'k2_unknownExtraLabel', redPattern: /has labels .*"ScdMystery"/, mutate: (graph) => { const oneNode = graph.nodes.find((candidate) => candidate.stableId === 'scd:Rubric/name'); oneNode.labels = oneNode.labels.concat(['ScdMystery']); } },
	{ twinName: 'f33_labelChanged', redPattern: /has labels/, mutate: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd:Rubric/name').labels = ['ForgedNode', 'ScdClass', 'DmeProperty']; } },
]);
const sourceFaultTwinList = Object.freeze([
	{ twinName: 's09_noteCitedInAnotherForm', faultFrom: (sourceText) => sourceText.replace('Human readable expression that describes a competency. See NOTE 3 and NOTE 4.', 'Human readable expression that describes a competency. See NOTES 3, 4.'), refusalPattern: /mentions a NOTE outside the declared citation form/ },
	{ twinName: 's10_noteCitedLowerCase', faultFrom: (sourceText) => sourceText.replace('Human readable expression that describes a competency. See NOTE 3 and NOTE 4.', 'Human readable expression that describes a competency. see note 3.'), refusalPattern: /mentions a NOTE outside the declared citation form/ },
	{ twinName: 's07_emptyAnnotation', faultFrom: (sourceText) => sourceText.replace('<td>Translations of the same statement may be given as further language-tagged values (Clause 7 b).</td>', '<td></td>'), refusalPattern: /Table 13 line \d+ \(row 'competencyStatement'\) has an empty SCD annotation cell/ },
	{ twinName: 's32_emptyNamespaceStandard', faultFrom: (sourceText) => sourceText.replace('<tr><td>ceds</td><td><code>https://w3id.org/CEDStandards/terms/</code></td><td>Common Education Data Standards (CEDS) Ontology</td></tr>', '<tr><td>ceds</td><td><code>https://w3id.org/CEDStandards/terms/</code></td><td></td></tr>'), refusalPattern: /Table 11 line \d+ \(row 'ceds'\) has an empty Standard cell/ },
]);
const AMENDMENT2_LABEL_LIST = Object.freeze(['j_clean the untouched graph round-trips clean, every node accounted for', 'j_pinned the declared omissions per kind are exactly the pinned counts', 'j_namespaceNotes the two Table 11 NOTEs ride on their namespace nodes']
	.concat(graphFaultTwinList.map((oneTwin) => (oneTwin.expectClean === true ? `j_graphTwin ${oneTwin.twinName} round-trips CLEAN` : `j_graphTwin ${oneTwin.twinName} observed RED`)))
	.concat(sourceFaultTwinList.map((oneTwin) => `j_sourceTwin ${oneTwin.twinName} refused by name`)));
taskList.push((args, next) => {
	harness.section('(j) AMENDMENT 2: nodes and properties accounted for, NOTEs by node, pinned omissions, the critic\'s faults as twins');
	if (!args.forgeResult) {
		failAbsent(AMENDMENT2_LABEL_LIST, isBundlePresent ? 'not checked: no forge result (see b_forge)' : absenceText);
		next('', args);
		return;
	}
	const twinTaskList = new taskListPlus();
	twinTaskList.push((twinArgs, twinNext) => verdictOverDouble({ forgeResult: args.forgeResult, outputName: 'amendment2Clean' }, (verdictError, verdict) => {
		harness.ok(AMENDMENT2_LABEL_LIST[0], !verdictError && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0, verdictError || JSON.stringify({ roundTripClean: verdict.roundTripClean, inventedTotal: verdict.inventedTotal, lostTotal: verdict.lostTotal }));
		const countByKind = verdictError ? {} : verdict.explicitlyOmittedList.reduce((byKind, oneItem) => ({ ...byKind, [oneItem.kind]: (byKind[oneItem.kind] || 0) + 1 }), {});
		harness.equal(AMENDMENT2_LABEL_LIST[1], JSON.stringify(countByKind, Object.keys(EXPECTED_OMISSION_COUNT_BY_KIND).sort()), JSON.stringify(EXPECTED_OMISSION_COUNT_BY_KIND, Object.keys(EXPECTED_OMISSION_COUNT_BY_KIND).sort()));
		const nodeByStableId = nodeByStableIdFrom(args.forgeResult);
		const noteOf = (stableId) => (nodeByStableId[stableId] === undefined ? undefined : nodeByStableId[stableId].properties.referencedNotes);
		harness.ok(AMENDMENT2_LABEL_LIST[2], /^NOTE 1—The DCMI and Schema\.org namespaces use the `http` scheme/.test(noteOf('scd:namespace:dcterms') || '') && noteOf('scd:namespace:schema') === noteOf('scd:namespace:dcterms') && /^NOTE 2—CEDS identifies its terms with opaque codes/.test(noteOf('scd:namespace:ceds') || '') && noteOf('scd:namespace:ceasn') === undefined, JSON.stringify({ dcterms: noteOf('scd:namespace:dcterms'), ceds: noteOf('scd:namespace:ceds') }));
		twinNext('', twinArgs);
	}));
	graphFaultTwinList.forEach((oneTwin, twinIndex) => twinTaskList.push((twinArgs, twinNext) => {
		const mutatedGraph = cloneJson({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges });
		oneTwin.mutate(mutatedGraph);
		verdictOverDouble({ forgeResult: mutatedGraph, outputName: `amendment2-${oneTwin.twinName}` }, (verdictError, verdict) => {
			const faultText = String(verdictError || '');
			const isClean = faultText === '' && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0;
			const isRed = oneTwin.expectClean === true ? false : (oneTwin.redPattern === null ? (faultText !== '' || verdict.roundTripClean === false) : oneTwin.redPattern.test(faultText));
			harness.ok(AMENDMENT2_LABEL_LIST[3 + twinIndex], oneTwin.expectClean === true ? isClean : isRed, faultText !== '' ? faultText.slice(0, 300) : JSON.stringify({ roundTripClean: verdict.roundTripClean, inventedTotal: verdict.inventedTotal, lostTotal: verdict.lostTotal }));
			twinNext('', twinArgs);
		});
	}));
	sourceFaultTwinList.forEach((oneTwin, twinIndex) => twinTaskList.push((twinArgs, twinNext) => {
		const { sourcePath, isFaulted } = fixtureSnapshotFrom({ fixtureName: `amendment2-${oneTwin.twinName}`, faultFrom: oneTwin.faultFrom });
		forgeOf({ sourcePath }, (forgeError) => {
			const refusalText = String(forgeError || '');
			harness.ok(AMENDMENT2_LABEL_LIST[3 + graphFaultTwinList.length + twinIndex], isFaulted && oneTwin.refusalPattern.test(refusalText), !isFaulted ? 'the fault pattern no longer matches the source' : (refusalText === '' ? 'the forge ACCEPTED the faulted source' : refusalText.slice(0, 300)));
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
