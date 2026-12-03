#!/usr/bin/env node
'use strict';

// test-dctermsForge.js — the DCMI Metadata Terms forge bundle (DCMI 2020-01-20, dublin_core_terms.nt), Docker-free.
// WRITTEN RED in odite P0 (STAID_INKWELL, 2026-11-30), before the bundle exists. P1b moves it to forges/dcterms/test/. Until then
// every expectation FAILS BY NAME ("not checked: <file> absent"), never by a crash.
//
// Every expected number is the P0 survey's MEASUREMENT of DCMI's N-Triples file (odite/P0/SURVEY-scdDcterms-113026.md Q6, Q7), made
// with grep and awk over the file, sharing no code with the forge. Nothing here was read back from forge output.
// NOTE: the snapshot's NOTICE file exists only if TQ accepts CC BY 4.0 (DESIGN-dctermsForge §0).

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the DCMI Metadata Terms forge: bundle, counts, identity, edges and crossRefs, refusals, determinism, round trip
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 every expectation PASS and every twin observed RED;  1 otherwise (and always 1 until P1b builds forges/dcterms).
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
const SOURCE_FILE_NAME = 'dublin_core_terms.nt';
const SOURCE_SHA256 = 'e377170fba243d07f31375ed1c85485c6b6566a6f2066ea8f0d7f56bdf47d994';
const NAMESPACE_IRI = 'http://purl.org/dc/terms/';

const REQUIRED_BUNDLE_FILE_LIST = Object.freeze([
	'parserDescriptor.ini', 'package.json', 'forgeDcterms.js', 'roundTripValidator.js', 'README_identityRules.md',
	'lib/dctermsForgeDeclaration.js', 'lib/dctermsSourceProfile.json', 'lib/nTriplesLoader.js',
	`assets/standardSourceData/01/${SOURCE_FILE_NAME}`, 'assets/standardSourceData/01/NOTICE', 'assets/standardSourceData/01/SHA256SUMS',
	'assets/standardSourceData/01/standardSourceLocation', 'assets/standardSourceData/01/README_PROVENANCE.md',
]);
const REQUIRED_DESCRIPTOR_LINE_LIST = Object.freeze([
	'standardName=DCTERMS', 'entryModule=forgeDcterms.js', 'roundTripValidator=roundTripValidator.js', 'defaultSnapshot=01', `sourceFile=${SOURCE_FILE_NAME}`,
]);

// SURVEY Q6, by rdf:type: 22 rdfs:Class, 55 rdf:Property, 12 rdfs:Datatype + 9 dcam:VocabularyEncodingScheme (DmeSupport), and the root
const EXPECTED_NODE_COUNT_BY_ROLE = Object.freeze({ DmeStandardRoot: 1, DmeClass: 22, DmeProperty: 55, DmeSupport: 21 });
// native-object statements (measured with grep: subPropertyOf 35 of 81, subClassOf 8 of 9, rangeIncludes 26, domainIncludes 1)
const EXPECTED_EDGE_COUNT_BY_TYPE_SUBSET = Object.freeze({ SUBPROPERTY_OF: 35, SUBCLASS_OF: 8 });
// foreign-object IRI statements carried in crossRefs: subPropertyOf 46, subClassOf 1, range 13, domain 3, seeAlso 20, equivalentProperty 1
const EXPECTED_CROSS_REF_TOTAL = 84;
// ⟪odite P1b ADDED (DECOROUS_INKWELL gate-1 ruling (e)); the 33 above are P0's, unchanged⟫ REFERENCES: dcam:rangeIncludes 25 native and
// defined + dcam:domainIncludes 1 = 26; the 26th rangeIncludes object, dcterms:Extent, is defined nowhere (README_ERRATA.md E1, ruling A)
const P1B_EXPECTED_REFERENCES_COUNT = 26;
const P1B_ERRATUM_E1_LINE = '<http://purl.org/dc/terms/format> <http://purl.org/dc/dcam/rangeIncludes> <http://purl.org/dc/terms/Extent> .\n';
// SURVEY Q7: every dcterms term SCD reuses, CTDL mentions or CTDL-ASN mentions (28), each a node of the forge
const EXPECTED_SHARED_TERM_LIST = Object.freeze([
	'Agent', 'audience', 'conformsTo', 'contributor', 'created', 'creator', 'date', 'dateCopyrighted', 'description', 'educationLevel', 'hasPart', 'identifier',
	'isPartOf', 'isVersionOf', 'language', 'license', 'modified', 'publisher', 'relation', 'requires', 'rights', 'rightsHolder', 'source', 'subject',
	'tableOfContents', 'title', 'type', 'valid',
]);
const EXPECTED_TITLE_CROSS_REF = Object.freeze({ raw: 'http://purl.org/dc/elements/1.1/title', locator: 'http://www.w3.org/2000/01/rdf-schema#subPropertyOf' });
const STABLE_ID_PATTERN = /^http:\/\/purl\.org\/dc\/terms\/([A-Za-z][A-Za-z0-9-]*)?$/;

const REFUSAL_FIXTURE_LIST = Object.freeze([
	{
		fixtureName: 'r1_blankNode', why: 'a statement with a blank-node object, which the subset does not admit',
		faultFrom: (sourceText) => `${sourceText}<http://purl.org/dc/terms/title> <http://www.w3.org/2000/01/rdf-schema#seeAlso> _:b0 .\n`, refusalPatternList: [/blank node/i],
	},
	{
		fixtureName: 'r2_foreignLanguageTag', why: 'a literal tagged @fr, where the source uses @en only',
		faultFrom: (sourceText) => sourceText.replace('"A name given to the resource."@en', '"A name given to the resource."@fr'), refusalPatternList: [/language/i, /@fr|fr/],
	},
	{
		fixtureName: 'r3_unmappedType', why: 'a native term typed with nothing the profile maps',
		faultFrom: (sourceText) => `${sourceText}<http://purl.org/dc/terms/zzPhantom> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Thing> .\n`, refusalPatternList: [/zzPhantom/, /type/i],
	},
]);
// ⟪odite P1b ADDED⟫ three more refusals, each by name: an unread predicate (the P1 lesson), a declared erratum the snapshot no longer
// states, and a second dangling native target (never minted, never a nearest match)
const P1B_REFUSAL_FIXTURE_LIST = Object.freeze([
	{
		fixtureName: 'r4_unprofiledPredicate', why: 'a native term stating a predicate the profile does not read',
		faultFrom: (sourceText) => `${sourceText}<http://purl.org/dc/terms/title> <http://www.w3.org/2004/02/skos/core#note> "zz"@en .\n`, refusalPatternList: [/skos\/core#note/, /does not read/],
	},
	{
		fixtureName: 'r5_erratumNoLongerStated', why: 'erratum E1\'s triple removed, so the declared erratum is unmet',
		faultFrom: (sourceText) => sourceText.replace(P1B_ERRATUM_E1_LINE, ''), refusalPatternList: [/erratum E1/, /0 time/],
	},
	{
		fixtureName: 'r6_secondDanglingTarget', why: 'a native rangeIncludes target the source does not define, beside E1',
		faultFrom: (sourceText) => `${sourceText}<http://purl.org/dc/terms/title> <http://purl.org/dc/dcam/rangeIncludes> <http://purl.org/dc/terms/zzNowhere> .\n`, refusalPatternList: [/zzNowhere/, /does not define/],
	},
]);

const temporaryDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'test-dctermsForge-'));
const cloneJson = (candidate) => JSON.parse(JSON.stringify(candidate));
const missingBundleFileList = REQUIRED_BUNDLE_FILE_LIST.filter((relativePath) => !fs.existsSync(path.join(BUNDLE_DIR, relativePath)));
const isBundlePresent = missingBundleFileList.length === 0;
const absenceText = `not checked: forges/dcterms is not built (${missingBundleFileList.slice(0, 3).join(', ')}${missingBundleFileList.length > 3 ? ', …' : ''} absent; P1b builds it)`;
const failAbsent = (labelList) => labelList.forEach((oneLabel) => harness.ok(oneLabel, false, absenceText));

const forgeOf = ({ sourcePath }, callback) => require(path.join(BUNDLE_DIR, 'forgeDcterms'))({ embedder: null }).forge({ sourcePath, owner: 'test', skipEmbedding: true }, callback);
const nodeByStableIdFrom = (forgeResult) => forgeResult.nodes.reduce((byStableId, oneNode) => ({ ...byStableId, [oneNode.stableId]: oneNode }), {});

const fixtureSnapshotFrom = ({ fixtureName, faultFrom }) => {
	const fixtureDirPath = path.join(temporaryDirPath, fixtureName);
	fs.cpSync(SNAPSHOT_DIR, fixtureDirPath, { recursive: true });
	const sourcePath = path.join(fixtureDirPath, SOURCE_FILE_NAME);
	const originalText = fs.readFileSync(sourcePath, 'utf8');
	const faultedText = faultFrom(originalText);
	fs.writeFileSync(sourcePath, faultedText);
	const sumsPath = path.join(fixtureDirPath, 'SHA256SUMS');
	fs.writeFileSync(sumsPath, fs.readFileSync(sumsPath, 'utf8').replace(SOURCE_SHA256, crypto.createHash('sha256').update(faultedText).digest('hex')));
	return { sourcePath, isFaulted: faultedText !== originalText };
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	harness.section('(a) the bundle: files, descriptor, snapshot integrity');
	REQUIRED_BUNDLE_FILE_LIST.forEach((relativePath) => harness.ok(`a_file ${relativePath} exists`, fs.existsSync(path.join(BUNDLE_DIR, relativePath)), 'absent: P1b builds it'));
	const descriptorPath = path.join(BUNDLE_DIR, 'parserDescriptor.ini');
	const descriptorText = fs.existsSync(descriptorPath) ? fs.readFileSync(descriptorPath, 'utf8') : '';
	harness.ok('a_descriptor carries the [parserDescriptor] header and the five keys', /^\[parserDescriptor\]$/m.test(descriptorText) && REQUIRED_DESCRIPTOR_LINE_LIST.every((oneLine) => descriptorText.split('\n').indexOf(oneLine) !== -1), descriptorText === '' ? 'parserDescriptor.ini absent' : descriptorText.slice(0, 200));
	const sourcePath = path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME);
	const sourceSha = fs.existsSync(sourcePath) ? crypto.createHash('sha256').update(fs.readFileSync(sourcePath)).digest('hex') : 'absent';
	harness.equal('a_snapshot the source is DCMI dublin_core_terms.nt byte for byte', sourceSha, SOURCE_SHA256);
	const noticePath = path.join(SNAPSHOT_DIR, 'NOTICE');
	harness.match('a_snapshot NOTICE attributes DCMI under CC BY 4.0', fs.existsSync(noticePath) ? fs.readFileSync(noticePath, 'utf8') : 'absent', /Creative Commons Attribution 4\.0|CC BY 4\.0/);
	next('', args);
});

const FORGE_LABEL_LIST = Object.freeze([
	'b_forge over snapshot 01 succeeds', 'b_metadata version 2020-01-20 from the provenance file', 'b_count node count by role',
	'b_identity every stableId matches the namespace pattern and equals termIri', 'b_identity every node carries _source DCTERMS',
	'b_identity dcterms:Agent is a DmeClass that keeps both rdf:types', 'c_edges SUBPROPERTY_OF and SUBCLASS_OF over native targets',
	'c_crossRefs every foreign-object IRI statement is carried', 'c_crossRefs title carries its /elements/1.1/ parent verbatim',
	'c_shared the 28 terms SCD, CTDL and CTDL-ASN use are all nodes',
]);
taskList.push((args, next) => {
	harness.section('(b) the forge over snapshot 01: counts and identity;  (c) edges, crossRefs, shared terms');
	if (!isBundlePresent) {
		failAbsent(FORGE_LABEL_LIST);
		next('', args);
		return;
	}
	forgeOf({ sourcePath: path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME) }, (forgeError, forgeResult) => {
		harness.ok(FORGE_LABEL_LIST[0], !forgeError, forgeError);
		if (forgeError) {
			failAbsent(FORGE_LABEL_LIST.slice(1));
			next('', args);
			return;
		}
		harness.ok(FORGE_LABEL_LIST[1], /2020-01-20/.test(forgeResult.metadata.version) && forgeResult.metadata.versionSource === 'provenance-file', JSON.stringify({ version: forgeResult.metadata.version, versionSource: forgeResult.metadata.versionSource }));
		const countByRole = forgeResult.nodes.reduce((byRole, oneNode) => ({ ...byRole, [oneNode.role]: (byRole[oneNode.role] || 0) + 1 }), {});
		harness.equal(FORGE_LABEL_LIST[2], JSON.stringify(Object.keys(countByRole).sort().map((oneRole) => [oneRole, countByRole[oneRole]])), JSON.stringify(Object.keys(EXPECTED_NODE_COUNT_BY_ROLE).sort().map((oneRole) => [oneRole, EXPECTED_NODE_COUNT_BY_ROLE[oneRole]])));
		const badIdentityList = forgeResult.nodes.filter((oneNode) => !STABLE_ID_PATTERN.test(oneNode.stableId) || oneNode.properties.termIri !== oneNode.stableId).map((oneNode) => oneNode.stableId);
		harness.ok(FORGE_LABEL_LIST[3], badIdentityList.length === 0, badIdentityList.slice(0, 5).join(', '));
		harness.ok(FORGE_LABEL_LIST[4], forgeResult.nodes.every((oneNode) => oneNode.properties._source === 'DCTERMS'), 'a node without _source DCTERMS');
		const nodeByStableId = nodeByStableIdFrom(forgeResult);
		const agentNode = nodeByStableId[`${NAMESPACE_IRI}Agent`];
		const agentTypeList = agentNode ? JSON.parse(agentNode.properties.rdfTypeList || '[]') : [];
		harness.ok(FORGE_LABEL_LIST[5], agentNode && agentNode.role === 'DmeClass' && agentTypeList.indexOf('http://www.w3.org/2000/01/rdf-schema#Class') !== -1 && agentTypeList.indexOf(`${NAMESPACE_IRI}AgentClass`) !== -1, JSON.stringify(agentNode ? [agentNode.role, agentTypeList] : 'absent'));
		const edgeCountByType = forgeResult.edges.reduce((byType, oneEdge) => ({ ...byType, [oneEdge.type]: (byType[oneEdge.type] || 0) + 1 }), {});
		harness.equal(FORGE_LABEL_LIST[6], JSON.stringify(Object.keys(EXPECTED_EDGE_COUNT_BY_TYPE_SUBSET).map((oneType) => [oneType, edgeCountByType[oneType] || 0])), JSON.stringify(Object.keys(EXPECTED_EDGE_COUNT_BY_TYPE_SUBSET).map((oneType) => [oneType, EXPECTED_EDGE_COUNT_BY_TYPE_SUBSET[oneType]])));
		const crossRefListOf = (oneNode) => JSON.parse(oneNode.properties.crossRefs || '[]');
		const crossRefTotal = forgeResult.nodes.reduce((total, oneNode) => total + crossRefListOf(oneNode).length, 0);
		harness.equal(FORGE_LABEL_LIST[7], crossRefTotal, EXPECTED_CROSS_REF_TOTAL);
		const titleNode = nodeByStableId[`${NAMESPACE_IRI}title`];
		harness.ok(FORGE_LABEL_LIST[8], titleNode && crossRefListOf(titleNode).some((oneRef) => oneRef.raw === EXPECTED_TITLE_CROSS_REF.raw && oneRef.locator === EXPECTED_TITLE_CROSS_REF.locator), JSON.stringify(titleNode ? crossRefListOf(titleNode) : 'absent'));
		const missingSharedList = EXPECTED_SHARED_TERM_LIST.filter((localName) => !nodeByStableId[`${NAMESPACE_IRI}${localName}`]);
		harness.ok(FORGE_LABEL_LIST[9], missingSharedList.length === 0, missingSharedList.join(', '));
		harness.equal('c_edges (P1b) REFERENCES over native, DEFINED targets: rangeIncludes 25 + domainIncludes 1', edgeCountByType.REFERENCES || 0, P1B_EXPECTED_REFERENCES_COUNT);
		const formatNode = nodeByStableId[`${NAMESPACE_IRI}format`];
		harness.ok('c_erratum (P1b) format carries sourceErratum E1 and no edge to the undefined Extent', Boolean(formatNode) && formatNode.properties.sourceErratum === 'E1' && !forgeResult.edges.some((oneEdge) => oneEdge.toRef && oneEdge.toRef.id === `${NAMESPACE_IRI}Extent`) && !nodeByStableId[`${NAMESPACE_IRI}Extent`], JSON.stringify(formatNode ? formatNode.properties.sourceErratum : 'absent'));
		next('', { ...args, forgeResult });
	});
});

taskList.push((args, next) => {
	harness.section('(d) the refusals of the strict N-Triples subset, each BY NAME');
	if (!isBundlePresent) {
		failAbsent(REFUSAL_FIXTURE_LIST.concat(P1B_REFUSAL_FIXTURE_LIST).map((oneFixture) => `d_refusal ${oneFixture.fixtureName}: ${oneFixture.why}`));
		next('', args);
		return;
	}
	const fixtureTaskList = new taskListPlus();
	REFUSAL_FIXTURE_LIST.concat(P1B_REFUSAL_FIXTURE_LIST).forEach((oneFixture) => fixtureTaskList.push((fixtureArgs, fixtureNext) => {
		const { sourcePath, isFaulted } = fixtureSnapshotFrom(oneFixture);
		harness.ok(`d_fixture ${oneFixture.fixtureName} actually changed the source`, isFaulted, 'the fault pattern no longer matches the source: fix the fixture, not the forge');
		forgeOf({ sourcePath }, (forgeError) => {
			const refusalText = String(forgeError || '');
			harness.ok(`d_refusal ${oneFixture.fixtureName}: ${oneFixture.why}`, refusalText !== '' && oneFixture.refusalPatternList.every((onePattern) => onePattern.test(refusalText)), refusalText === '' ? 'the forge ACCEPTED the faulted source' : refusalText.slice(0, 300));
			fixtureNext('', fixtureArgs);
		});
	}));
	pipeRunner(fixtureTaskList.getList(), {}, () => next('', args));
});

const DETERMINISM_LABEL = 'e_determinism two forges of snapshot 01 are byte-identical';
taskList.push((args, next) => {
	harness.section('(e) determinism');
	if (!args.forgeResult) {
		failAbsent([DETERMINISM_LABEL]);
		next('', args);
		return;
	}
	forgeOf({ sourcePath: path.join(SNAPSHOT_DIR, SOURCE_FILE_NAME) }, (forgeError, secondResult) => {
		harness.ok(DETERMINISM_LABEL, !forgeError && JSON.stringify({ nodes: secondResult.nodes, edges: secondResult.edges }) === JSON.stringify({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges }), forgeError || 'the two forges differ');
		next('', args);
	});
});

const ROUND_TRIP_LABEL_LIST = Object.freeze([
	'f_roundTrip clean: invented 0, lost 0 over the declared domain (696 of 700 triples; P1b rulings A and B)', 'f_roundTrip twin observed RED: a dropped SUBPROPERTY_OF edge is lost', 'f_roundTrip twin observed RED: a phantom Property is invented',
]);
const verdictOverDouble = ({ forgeResult, outputName }, callback) => {
	const outputPath = path.join(temporaryDirPath, outputName);
	fs.mkdirSync(outputPath, { recursive: true });
	require(path.join(BUNDLE_DIR, 'roundTripValidator')).validateWithReader({ reader: roundTripHarness.graphDoubleFrom({ forgeResult }), snapshotPath: SNAPSHOT_DIR, outputPath, graphIdentity: { containerName: 'graphDouble' } }, callback);
};
taskList.push((args, next) => {
	harness.section('(f) the round trip over the graph double, and its two RED twins');
	if (!args.forgeResult) {
		failAbsent(ROUND_TRIP_LABEL_LIST);
		next('', args);
		return;
	}
	verdictOverDouble({ forgeResult: args.forgeResult, outputName: 'clean' }, (verdictError, verdict) => {
		harness.ok(ROUND_TRIP_LABEL_LIST[0], !verdictError && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0, verdictError || JSON.stringify({ roundTripClean: verdict.roundTripClean, inventedTotal: verdict.inventedTotal, lostTotal: verdict.lostTotal }));
		const subpropertyEdgeIndex = args.forgeResult.edges.findIndex((oneEdge) => oneEdge.type === 'SUBPROPERTY_OF');
		const droppedResult = cloneJson({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges.filter((oneEdge, edgeIndex) => edgeIndex !== subpropertyEdgeIndex) });
		verdictOverDouble({ forgeResult: droppedResult, outputName: 'dropped' }, (droppedError, droppedVerdict) => {
			harness.ok(ROUND_TRIP_LABEL_LIST[1], subpropertyEdgeIndex !== -1 && !droppedError && droppedVerdict.lostTotal > 0, droppedError || `lost ${droppedVerdict.lostTotal}`);
			const inventedResult = cloneJson({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges });
			const templateNode = inventedResult.nodes.find((oneNode) => oneNode.stableId === `${NAMESPACE_IRI}title`);
			inventedResult.nodes.push({ ...cloneJson(templateNode), stableId: `${NAMESPACE_IRI}zzPhantom`, properties: { ...cloneJson(templateNode.properties), termIri: `${NAMESPACE_IRI}zzPhantom`, name: 'zzPhantom' } });
			verdictOverDouble({ forgeResult: inventedResult, outputName: 'invented' }, (inventedError, inventedVerdict) => {
				harness.ok(ROUND_TRIP_LABEL_LIST[2], !inventedError && inventedVerdict.inventedTotal > 0, inventedError || `invented ${inventedVerdict.inventedTotal}`);
				// ⟪odite P1b ADDED (work order gate "Round trip")⟫ two more RED twins: a duplicate node, and a property the round trip does not read
				const duplicatedResult = cloneJson({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges });
				duplicatedResult.nodes.push(cloneJson(duplicatedResult.nodes.find((oneNode) => oneNode.stableId === `${NAMESPACE_IRI}title`)));
				verdictOverDouble({ forgeResult: duplicatedResult, outputName: 'duplicated' }, (duplicatedError, duplicatedVerdict) => {
					harness.ok('f_roundTrip twin observed RED (P1b): a duplicate node is a fault', Boolean(duplicatedError) && /stableId 'http:\/\/purl\.org\/dc\/terms\/title'/.test(String(duplicatedError)), duplicatedError || `accepted: ${JSON.stringify({ roundTripClean: duplicatedVerdict.roundTripClean, inventedTotal: duplicatedVerdict.inventedTotal })}`);
					const unreadResult = cloneJson({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges });
					unreadResult.nodes.find((oneNode) => oneNode.stableId === `${NAMESPACE_IRI}title`).properties.zzUnread = 'x';
					verdictOverDouble({ forgeResult: unreadResult, outputName: 'unread' }, (unreadError, unreadVerdict) => {
						harness.ok('f_roundTrip twin observed RED (P1b): an unread property is a fault', Boolean(unreadError) && /zzUnread/.test(String(unreadError)), unreadError || `accepted: ${JSON.stringify({ roundTripClean: unreadVerdict.roundTripClean })}`);
						next('', args);
					});
				});
			});
		});
	});
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(temporaryDirPath, { recursive: true, force: true });
	harness.report();
});
