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
	'lib/scdForgeDeclaration.js', 'lib/scdSourceProfile.json',
	`assets/standardSourceData/01/${SOURCE_FILE_NAME}`, 'assets/standardSourceData/01/LICENSE', 'assets/standardSourceData/01/SHA256SUMS',
	'assets/standardSourceData/01/standardSourceLocation', 'assets/standardSourceData/01/README_PROVENANCE.md',
]);
const REQUIRED_DESCRIPTOR_LINE_LIST = Object.freeze([
	'standardName=SCD', 'entryModule=forgeScd.js', 'roundTripValidator=roundTripValidator.js', 'defaultSnapshot=01', `sourceFile=${SOURCE_FILE_NAME}`,
]);

// SURVEY Q2: 6 + 92 + 2 + 8, plus the root
const EXPECTED_NODE_COUNT_BY_ROLE = Object.freeze({ DmeStandardRoot: 1, DmeClass: 6, DmeProperty: 92, DmeOptionSet: 2, DmeOptionValue: 8 });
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
const EXPECTED_METHOD_SCHEME_IRI = 'https://purl.ieee.org/sa/scd/vocab/rubricMethod';
// the reused terms a bridge will use (SURVEY Q8), each [stableId, termIri, termCurie], read off Tables 13 to 20
const EXPECTED_REUSED_TERM_LIST = Object.freeze([
	['scd:CompetencyDefinition/competencyStatement', 'https://purl.org/ctdlasn/terms/competencyText', 'ceasn:competencyText'],
	['scd:CompetencyDefinition/typeLabel', 'https://purl.org/ctdlasn/terms/competencyCategory', 'ceasn:competencyCategory'],
	['scd:ResourceAssociation/weight', 'https://purl.org/ctdlasn/terms/weight', 'ceasn:weight'],
	['scd:RubricCriterion/weight', 'https://purl.org/ctdlasn/terms/weight', 'ceasn:weight'],
	['scd:RubricCriterionLevel/feedback', 'https://purl.org/ctdlasn/terms/feedback', 'ceasn:feedback'],
	['scd:CompetencyDefinition/ownedBy', 'https://purl.org/ctdl/terms/ownedBy', 'ceterms:ownedBy'],
	['scd:CompetencyFramework/ownedBy', 'https://purl.org/ctdl/terms/ownedBy', 'ceterms:ownedBy'],
	['scd:ResourceAssociation/ownedBy', 'https://purl.org/ctdl/terms/ownedBy', 'ceterms:ownedBy'],
	['scd:RubricCriterion/category', 'https://w3id.org/CEDStandards/terms/P001469', 'ceds:P001469'],
	['scd:RubricCriterionLevel/score', 'https://w3id.org/CEDStandards/terms/P001475', 'ceds:P001475'],
	['scd:CompetencyDefinition/name', 'http://purl.org/dc/terms/title', 'dcterms:title'],
	['scd:CompetencyFramework/authoritativeSource', 'http://purl.org/dc/terms/source', 'dcterms:source'],
	['scd:ResourceAssociation/associationType/vocab/hasPart', 'http://purl.org/dc/terms/hasPart', 'dcterms:hasPart'],
	['scd:CompetencyDefinition/hasPart', 'http://purl.org/dc/terms/hasPart', 'dcterms:hasPart'],
	['scd:Rubric/method/vocab/automated', 'https://purl.ieee.org/sa/scd/vocab/rubricMethod/automated', 'scd:vocab/rubricMethod/automated'],
]);
// SURVEY Q2 defects, carried verbatim (never repaired)
const EXPECTED_VERBATIM_CELL_LIST = Object.freeze([
	{ stableId: 'scd:CompetencyDefinition/referenceCode', propertyName: 'cardinality', expected: '0.1*', why: 'D3: not UML, carried as written' },
	{ stableId: 'scd:CompetencyFramework/conformsTo', propertyName: 'ordinality', expected: '', why: 'D4: the Ord. cell is empty' },
	{ stableId: 'scd:RubricCriterion/name', propertyName: 'ordinality', expected: 'M', why: 'D5: M with 0..1, carried' },
	{ stableId: 'scd:RubricCriterionLevel/isCompetencyDefinition', propertyName: 'ordinality', expected: 'O', why: 'D1: the short row read by its erratum' },
	{ stableId: 'scd:RubricCriterionLevel/isCompetencyDefinition', propertyName: 'cardinality', expected: '0..*', why: 'D1' },
	{ stableId: 'scd:RubricCriterionLevel/isCompetencyDefinition', propertyName: 'sourceErratum', expected: 'D1', why: 'D1 is stamped on its node' },
]);
const STABLE_ID_PATTERN = /^scd:(root|[A-Za-z][A-Za-z0-9]*(\/[A-Za-z][A-Za-z0-9]*(\/vocab(\/[A-Za-z][A-Za-z0-9]*)?)?)?)$/;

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
	const fixtureDirPath = path.join(temporaryDirPath, fixtureName);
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
	'c_terms termNamespace counts over Tables 12 to 20', 'c_terms the 6 id Properties carry no termIri', 'c_terms the reused terms carry termIri and termCurie verbatim',
	'c_terms the option values of each Option Set', 'c_terms the method Option Set carries its scheme IRI', 'd_errata verbatim cells and the D1 stamp',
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
		const wrongTermList = EXPECTED_REUSED_TERM_LIST.filter(([stableId, termIri, termCurie]) => !nodeByStableId[stableId] || nodeByStableId[stableId].properties.termIri !== termIri || nodeByStableId[stableId].properties.termCurie !== termCurie);
		harness.ok(FORGE_LABEL_LIST[8], wrongTermList.length === 0, JSON.stringify(wrongTermList.map(([stableId]) => [stableId, nodeByStableId[stableId] ? [nodeByStableId[stableId].properties.termIri, nodeByStableId[stableId].properties.termCurie] : 'absent'])));
		const valueNameListBySet = forgeResult.nodes.filter((oneNode) => oneNode.role === 'DmeOptionValue').reduce((bySet, oneNode) => {
			const setStableId = oneNode.stableId.replace(/\/[^/]+$/, '');
			return { ...bySet, [setStableId]: (bySet[setStableId] || []).concat([oneNode.properties.name]).sort() };
		}, {});
		harness.equal(FORGE_LABEL_LIST[9], JSON.stringify(valueNameListBySet, Object.keys(valueNameListBySet).sort()), JSON.stringify(EXPECTED_OPTION_VALUE_NAME_LIST_BY_SET, Object.keys(EXPECTED_OPTION_VALUE_NAME_LIST_BY_SET).sort()));
		const methodSet = nodeByStableId['scd:Rubric/method/vocab'];
		harness.equal(FORGE_LABEL_LIST[10], methodSet ? methodSet.properties.schemeIri : 'absent', EXPECTED_METHOD_SCHEME_IRI);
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
	'g_roundTrip clean: invented 0, lost 0', 'g_roundTrip twin observed RED: a dropped termIri is lost', 'g_roundTrip twin observed RED: a phantom Property is invented',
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
				harness.ok(ROUND_TRIP_LABEL_LIST[2], !inventedError && inventedVerdict.inventedTotal > 0, inventedError || `invented ${inventedVerdict.inventedTotal}`);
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
	const declaredProfile = require(path.join(BUNDLE_DIR, 'lib', 'scdSourceProfile.json'));
	const realSourceText = fs.readFileSync(path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME), 'utf8');
	const profileWithout = (erratumId) => ({
		...cloneJson(declaredProfile),
		rowShapeErratumList: declaredProfile.rowShapeErratumList.filter((oneErratum) => oneErratum.erratumId !== erratumId),
		cellTextErratumList: declaredProfile.cellTextErratumList.filter((oneErratum) => oneErratum.erratumId !== erratumId),
		tableShapeErratumList: declaredProfile.tableShapeErratumList.filter((oneErratum) => oneErratum.erratumId !== erratumId),
	});
	harness.ok('h_control the declared profile reads the real source', scdTableLoader.readTables({ sourceText: realSourceText }).refusalText === undefined, scdTableLoader.readTables({ sourceText: realSourceText }).refusalText);
	ERRATUM_REMOVED_LIST.forEach((oneCase, caseIndex) => {
		const verdict = scdTableLoader.loaderFor({ sourceProfile: profileWithout(oneCase.erratumId) }).readTables({ sourceText: realSourceText });
		harness.ok(ERRATA_LABEL_LIST[caseIndex], verdict.refusalText !== undefined && oneCase.refusalPattern.test(verdict.refusalText), verdict.refusalText === undefined ? 'ACCEPTED without the erratum' : verdict.refusalText);
	});
	SOURCE_REPAIRED_LIST.forEach((oneCase, caseIndex) => {
		const repairedText = oneCase.repairFrom(realSourceText);
		const verdict = scdTableLoader.readTables({ sourceText: repairedText });
		harness.ok(ERRATA_LABEL_LIST[ERRATUM_REMOVED_LIST.length + caseIndex], repairedText !== realSourceText && verdict.refusalText !== undefined && oneCase.refusalPattern.test(verdict.refusalText), repairedText === realSourceText ? 'the repair pattern no longer matches the source: fix the fixture' : (verdict.refusalText === undefined ? 'ACCEPTED the repaired source' : verdict.refusalText));
	});
	next('', args);
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(temporaryDirPath, { recursive: true, force: true });
	harness.report();
});
