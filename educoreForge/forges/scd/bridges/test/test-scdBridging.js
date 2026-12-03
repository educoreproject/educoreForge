#!/usr/bin/env node
'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: SCD's bridges (odite P2, WORKORDER-P2-scdBridges-120226): declared reuse, exact node or orphan; judged, hygienic
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     (a) composition: forges/scd/bridges composes exactly seven bridges (the judged facet toward ceds and ctdl, odite P2b's Borrowed
         judged facet toward ctdl only, the declared reuse pairs CedsReuse and CtdlReuse, the CtdlasnCitation and DctermsCitation
         citations), each with the pairing kind and basis the data file names
     (b) the judged subject set is every forged ScdProperty minus the terms the P2 declared facets walk (82 = 92 - 10); odite P1b's
         dcterms citation does NOT shrink it (a dcterms term is no hub term, and the 61 judged edges stay main's), and its evidence
         allow-list renders none of termIri, termNamespace, termDescription, crossRefs; no rendered SCD text carries a hub identifier.
         odite P2b: the BORROWED subject set is the reused terms (dcterms aside) minus every row whose own term belongs to a hub the
         Borrowed facet pairs with (THE RULE: a row is not judged to the hub whose own term it is), so 7; the facet pairs with ctdl only
         (no CEDS pairing this phase), declares subjectDiscriminator 'borrowed', and renders exactly facet ''s allow-list
     (c) the walk over the forged SCD graph: the 10 reused terms and the 26 dcterms citations, each with its raw target and owl:sameAs; an unlisted namespace and a
         termIri outside its namespace are REFUSED by name
     (d) end to end: each declared SCD plugin runs through the whole run over the REAL forged SCD, CTDL-ASN, CTDL and CEDS graphs and
         writes exactly the expected DECLARED_CORRESPONDENCE edges, judging nothing; the citation writes its declared no-SSSOM note
     (e) the injected fault: a ceasn termIri one character off ORPHANS (no edge, the orphan named in the block), never a near match
     Pure: no Docker, no network, no judge.
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
require('../../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const path = require('path');

const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..');
const FORGES_DIR_PATH = path.join(TREE_ROOT, 'forges');
const BRIDGES_DIR_PATH = path.join(FORGES_DIR_PATH, 'scd', 'bridges');
const FRAMEWORK_TEST_DIR = path.join(TREE_ROOT, 'lib', 'bridge-framework', 'test');
const pluginRegistryLib = require(path.join(TREE_ROOT, 'lib', 'bridge-framework', 'pluginRegistry'));
const decisionBlockLib = require(path.join(TREE_ROOT, 'lib', 'bridge-framework', 'decisionBlock'));
const toyBridgeScenario = require(path.join(FRAMEWORK_TEST_DIR, 'testSupport', 'toyBridgeScenario'));
const scdBridging = require(path.join(BRIDGES_DIR_PATH, 'scdBridging'));
const termIriTargetForm = require(path.join(BRIDGES_DIR_PATH, 'scdTermIriTargetForm.json'));
const judgedSubjectIdList = require(path.join(BRIDGES_DIR_PATH, 'scdJudgedSubjectIdList.json'));
const borrowedJudgedSubjectIdList = require(path.join(BRIDGES_DIR_PATH, 'scdBorrowedJudgedSubjectIdList.json'));
const hubPairing = require(path.join(BRIDGES_DIR_PATH, 'scdHubPairing.json'));

// ⟪odite P1b⟫ measured 2026-12-03 by the end-to-end run below and checked equal to P1b survey Q4's 26 rows, read from the SCD forge independently
const P1B_DCTERMS_EXPECTED_EDGE_TEXT = [
	'scd:CompetencyDefinition/audience>http://purl.org/dc/terms/audience>owl:sameAs',
	'scd:CompetencyDefinition/conformsTo>http://purl.org/dc/terms/conformsTo>owl:sameAs',
	'scd:CompetencyDefinition/description>http://purl.org/dc/terms/description>owl:sameAs',
	'scd:CompetencyDefinition/hasPart>http://purl.org/dc/terms/hasPart>owl:sameAs',
	'scd:CompetencyDefinition/name>http://purl.org/dc/terms/title>owl:sameAs',
	'scd:CompetencyDefinition/requires>http://purl.org/dc/terms/requires>owl:sameAs',
	'scd:CompetencyDefinition/type>http://purl.org/dc/terms/type>owl:sameAs',
	'scd:CompetencyFramework/authoritativeSource>http://purl.org/dc/terms/source>owl:sameAs',
	'scd:CompetencyFramework/conformsTo>http://purl.org/dc/terms/conformsTo>owl:sameAs',
	'scd:CompetencyFramework/description>http://purl.org/dc/terms/description>owl:sameAs',
	'scd:CompetencyFramework/name>http://purl.org/dc/terms/title>owl:sameAs',
	'scd:ResourceAssociation/associationType/vocab/conformsTo>http://purl.org/dc/terms/conformsTo>owl:sameAs',
	'scd:ResourceAssociation/associationType/vocab/hasPart>http://purl.org/dc/terms/hasPart>owl:sameAs',
	'scd:ResourceAssociation/associationType/vocab/requires>http://purl.org/dc/terms/requires>owl:sameAs',
	'scd:ResourceAssociation/conformsTo>http://purl.org/dc/terms/conformsTo>owl:sameAs',
	'scd:Rubric/conformsTo>http://purl.org/dc/terms/conformsTo>owl:sameAs',
	'scd:Rubric/description>http://purl.org/dc/terms/description>owl:sameAs',
	'scd:Rubric/name>http://purl.org/dc/terms/title>owl:sameAs',
	'scd:RubricCriterion/conformsTo>http://purl.org/dc/terms/conformsTo>owl:sameAs',
	'scd:RubricCriterion/description>http://purl.org/dc/terms/description>owl:sameAs',
	'scd:RubricCriterion/hasPart>http://purl.org/dc/terms/hasPart>owl:sameAs',
	'scd:RubricCriterion/name>http://purl.org/dc/terms/title>owl:sameAs',
	'scd:RubricCriterion/requires>http://purl.org/dc/terms/requires>owl:sameAs',
	'scd:RubricCriterionLevel/conformsTo>http://purl.org/dc/terms/conformsTo>owl:sameAs',
	'scd:RubricCriterionLevel/description>http://purl.org/dc/terms/description>owl:sameAs',
	'scd:RubricCriterionLevel/name>http://purl.org/dc/terms/title>owl:sameAs',
].join('|');
// the expected landings, measured 2026-12-02 on the DEV gate-7 graph and written down here as the gate's own oracle (DEVLOG-P2 §1)
const EXPECTED_EDGE_TEXT_BY_BRIDGE_NAME = Object.freeze({
	scdCtdlasnCitationCtdlasnDeclaredCorrespondence: [
		'scd:CompetencyDefinition/competencyStatement>ceasn:competencyText>owl:sameAs',
		'scd:CompetencyDefinition/typeLabel>ceasn:competencyCategory>owl:sameAs',
		'scd:ResourceAssociation/weight>ceasn:weight>owl:sameAs',
		'scd:RubricCriterion/weight>ceasn:weight>owl:sameAs',
		'scd:RubricCriterionLevel/feedback>ceasn:feedback>owl:sameAs',
	].join('|'),
	scdCedsReuseCedsDeclaredCorrespondence: [
		'scd:RubricCriterion/category>https://w3id.org/CEDStandards/terms/P001469>owl:sameAs',
		'scd:RubricCriterionLevel/score>https://w3id.org/CEDStandards/terms/P001475>owl:sameAs',
	].join('|'),
	scdCtdlReuseCtdlDeclaredCorrespondence: [
		'scd:CompetencyDefinition/ownedBy>ceterms:ownedBy>owl:sameAs',
		'scd:CompetencyFramework/ownedBy>ceterms:ownedBy>owl:sameAs',
		'scd:ResourceAssociation/ownedBy>ceterms:ownedBy>owl:sameAs',
	].join('|'),
	// ⟪odite P1b⟫ the 26 dcterms rows of SCD Clause 8 (23 Property, 3 Option Value), each to the dcterms node whose stableId IS the
	// termIri (P1b survey Q4, evidence/scdDctermsRows-f05ff8a1.txt)
	scdDctermsCitationDctermsDeclaredCorrespondence: P1B_DCTERMS_EXPECTED_EDGE_TEXT,
});
// each declared plugin's run: the target standard, its recipe token and bundle, its standardName
const DECLARED_RUN_ROW_LIST = Object.freeze([
	{ bridgeName: 'scdCtdlasnCitationCtdlasnDeclaredCorrespondence', targetToken: 'ctdlasn', targetStandardName: 'CTDLASN', pairingKind: 'citation' },
	{ bridgeName: 'scdCedsReuseCedsDeclaredCorrespondence', targetToken: 'ceds', targetStandardName: 'CEDS', pairingKind: 'hub' },
	{ bridgeName: 'scdCtdlReuseCtdlDeclaredCorrespondence', targetToken: 'ctdl', targetStandardName: 'CTDL', pairingKind: 'hub' },
	{ bridgeName: 'scdDctermsCitationDctermsDeclaredCorrespondence', targetToken: 'dcterms', targetStandardName: 'DCTERMS', pairingKind: 'citation' },
]);
// ⟪odite P1b⟫ the reused-by-identity prefixes that do NOT leave the judged set: the work order holds the 61 judged SCD edges equal to
// main's, and a dcterms term is no hub term, so judging SCD's dcterms terms against CEDS and CTDL keeps its meaning
const JUDGED_DESPITE_REUSE_PREFIX_LIST = Object.freeze(['dcterms']);
const F9_EXCLUDED_FIELD_LIST = Object.freeze(['termIri', 'termNamespace', 'termDescription', 'crossRefs', 'clauseRef', 'sourceTables', 'scdStableId', 'searchText']);
const HUB_IDENTIFIER_PATTERN = /\b(?:ceds|ceterms|ceasn|qdata):|\b[PC]\d{6}\b|CEDStandards|purl\.org\/ctdl/i;

// forgedStandardOf — one bundle forged in process at its default snapshot (no embedding), or { error }
const parserDescriptorValueOf = ({ token, name }) => (fs.readFileSync(path.join(FORGES_DIR_PATH, token, 'parserDescriptor.ini'), 'utf8').match(new RegExp(`^${name}=(.*)$`, 'm')) || [])[1];
const forgedStandardOf = ({ token }, callback) => {
	const bundleDirPath = path.join(FORGES_DIR_PATH, token);
	const sourcePath = path.join(bundleDirPath, 'assets', 'standardSourceData', parserDescriptorValueOf({ token, name: 'defaultSnapshot' }), parserDescriptorValueOf({ token, name: 'sourceFile' }));
	require(path.join(bundleDirPath, parserDescriptorValueOf({ token, name: 'entryModule' })))({ embedder: null }).forge({ sourcePath, owner: moduleName, skipEmbedding: true }, callback);
};

const doubleNodeOf = (oneNode) => ({ stableId: oneNode.stableId, labels: oneNode.labels.slice(), properties: { ...oneNode.properties, stableId: oneNode.stableId } });
const doubleEdgeOf = (oneEdge) => ({ fromStableId: oneEdge.fromRef.id, toStableId: oneEdge.toRef.id, type: oneEdge.type, properties: { ...(oneEdge.properties || {}) } });
const edgeTextOf = (result) => (result.graphDouble ? result.graphDouble.state.writtenEdgeList.map((oneEdge) => `${oneEdge.fromStableId}>${oneEdge.toStableId}>${oneEdge.properties.sourcePredicate}`).sort().join('|') : '');
const faultTextOf = (result) => String(result.runError || result.constructionError || result.thrownFromRun || '');
const forensicsFileListOf = (result) => {
	const baseDirPath = result.stores && result.stores.matchForensics ? result.stores.matchForensics.baseDirPath : null;
	if (baseDirPath === null || !fs.existsSync(baseDirPath)) {
		return [];
	}
	return fs.readdirSync(baseDirPath).reduce((soFar, pairDirName) => soFar.concat(fs.statSync(path.join(baseDirPath, pairDirName)).isDirectory() ? fs.readdirSync(path.join(baseDirPath, pairDirName)).map((fileName) => path.join(baseDirPath, pairDirName, fileName)) : []), []);
};
const lastFrozenTextOf = (result) => {
	const rowList = result.stores ? result.stores.decisionStore.rowList : [];
	return rowList.length === 0 ? '' : rowList[rowList.length - 1].frozenText;
};

// declaredRunOf — ONE declared SCD plugin through the whole run (the DR test's form), over the given graph double
const declaredRunOf = ({ graph, runRow }, callback) => {
	const scenario = toyBridgeScenario.makeScenario();
	scenario.forgesDirOverride = FORGES_DIR_PATH;
	scenario.graph = graph;
	scenario.hangGuardMs = 120000;
	scenario.spec = {
		inGraph: { graphName: 'DEV_scdBridgingDouble' },
		bridge: runRow.bridgeName,
		source: 'scd',
		hub: runRow.targetToken,
		applyLabel: 'BridgedRelation',
		rebridge: true,
		config: { limit: undefined, offset: undefined, sourceStandard: 'scd', sourceStandardName: 'SCD', sourceVersion: '1484.20.3 working draft 2026-11-05', hubVersion: 'current', hubStandardName: runRow.targetStandardName, pairWith: undefined, pairWithVersion: undefined, familyStandards: ['scd'], ...(runRow.pairingKind === 'citation' ? { pairingKind: 'citation' } : {}) },
	};
	toyBridgeScenario.runScenario(scenario, (unusedError, result) => callback(result));
};

// a fake source reader over forged nodes: the reader's role filter (graphReader.js readSourceNodes), nothing more
const sourceReaderOver = (nodeList) => ({
	readSourceNodes: ({ roleList }, callback) => callback('', nodeList.filter((oneNode) => roleList.indexOf(oneNode.properties.role) !== -1).map((oneNode) => ({ stableId: oneNode.stableId, labels: oneNode.labels, properties: oneNode.properties }))),
});
const silentXLog = { status: () => {}, error: () => {} };
const walkOf = ({ facetName, nodeList }, callback) => scdBridging.bridgeHooksByFacetName[facetName].walkSourceAssertions({ sourceChannelPathByKey: {}, sourceReader: sourceReaderOver(nodeList), xLog: silentXLog }, callback);

// ---------------------------------------------------------------------------------------------------------------------------
harness.section('(a) composition: exactly seven SCD bridges, each with the pairing the data file names');
const registry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: FORGES_DIR_PATH });
const scdEntryList = Object.keys(registry.entryByBridgeName).sort().map((bridgeName) => registry.entryByBridgeName[bridgeName]).filter((oneEntry) => oneEntry.standardKey === 'scd');
harness.equal('the SCD bridges, their target, basis and pairing kind', scdEntryList.map((oneEntry) => `${oneEntry.bridgeName}:${oneEntry.targetHub}:${oneEntry.bridgeDeclaration.matchBasis}:${oneEntry.bridgeDeclaration.pairingKind === undefined ? 'hub' : oneEntry.bridgeDeclaration.pairingKind}`).join(','), [
	'scdBorrowedCtdlDerivedPlugin:ctdl:derived:hub',
	'scdCedsDerivedPlugin:ceds:derived:hub',
	'scdCedsReuseCedsDeclaredCorrespondence:ceds:declared:hub',
	'scdCtdlDerivedPlugin:ctdl:derived:hub',
	'scdCtdlReuseCtdlDeclaredCorrespondence:ctdl:declared:hub',
	'scdCtdlasnCitationCtdlasnDeclaredCorrespondence:ctdlasn:declared:citation',
	'scdDctermsCitationDctermsDeclaredCorrespondence:dcterms:declared:citation',
].join(','));
const judgedEntryList = scdEntryList.filter((oneEntry) => oneEntry.bridgeDeclaration.matchBasis === 'derived');
harness.equal('each judged bridge retrieves by cosineTopK-v1, k 40, floor 0.3 (SCD forges no text nodes)', judgedEntryList.map((oneEntry) => `${oneEntry.bridgeDeclaration.candidateRetrieval.method}/${oneEntry.bridgeDeclaration.candidateRetrieval.k}/${oneEntry.bridgeDeclaration.candidateRetrieval.floor}`).join(','), 'cosineTopK-v1/40/0.3,cosineTopK-v1/40/0.3,cosineTopK-v1/40/0.3');
harness.equal('every declared SCD bridge states owl:sameAs and nothing else', scdEntryList.filter((oneEntry) => oneEntry.bridgeDeclaration.matchBasis === 'declared').map((oneEntry) => oneEntry.bridgeDeclaration.predicateSource.predicateList.join('+')).join(','), 'owl:sameAs,owl:sameAs,owl:sameAs,owl:sameAs');

// ---------------------------------------------------------------------------------------------------------------------------
const sequence = [];
const forgedByToken = {};
['scd', 'ctdlasn', 'ctdl', 'ceds', 'dcterms'].forEach((token) => sequence.push((done) => forgedStandardOf({ token }, (forgeError, forgeResult) => {
	harness.equal(`the ${token} forge, in process`, String(forgeError || ''), '');
	forgedByToken[token] = forgeResult;
	done();
})));

sequence.push((done) => {
	harness.section('(b) the judged subject set and the judge\'s view (critique F9)');
	const scdNodeList = forgedByToken.scd.nodes;
	const propertyNodeList = scdNodeList.filter((oneNode) => oneNode.labels.indexOf('ScdProperty') !== -1);
	const reusedStableIdList = scdNodeList.filter((oneNode) => termIriTargetForm.reusedNamespaceByPrefix[oneNode.properties.termNamespace] !== undefined && JUDGED_DESPITE_REUSE_PREFIX_LIST.indexOf(oneNode.properties.termNamespace) === -1).map((oneNode) => oneNode.stableId).sort();
	const expectedSubjectIdList = propertyNodeList.map((oneNode) => oneNode.stableId).filter((stableId) => reusedStableIdList.indexOf(stableId) === -1).sort();
	harness.equal('92 properties, 10 reused by identity, 82 judged', `${propertyNodeList.length}/${reusedStableIdList.length}/${judgedSubjectIdList.length}`, '92/10/82');
	harness.equal('scdJudgedSubjectIdList.json is exactly every ScdProperty minus the reused terms', JSON.stringify(judgedSubjectIdList.slice().sort()), JSON.stringify(expectedSubjectIdList));
	const allowList = scdBridging.standardBridging.facetList.find((oneFacet) => oneFacet.facetName === '').subjectRenderingAllowList;
	harness.equal('the allow-list renders none of the excluded fields', allowList.filter((fieldName) => F9_EXCLUDED_FIELD_LIST.indexOf(fieldName) !== -1).join(','), '');
	const leakList = propertyNodeList.filter((oneNode) => judgedSubjectIdList.indexOf(oneNode.stableId) !== -1).flatMap((oneNode) => allowList.filter((fieldName) => HUB_IDENTIFIER_PATTERN.test(String(oneNode.properties[fieldName] === undefined ? '' : oneNode.properties[fieldName]))).map((fieldName) => `${oneNode.stableId}.${fieldName}`));
	harness.equal('no rendered field of a judged subject carries a hub identifier', leakList.join(','), '');
	harness.ok('twin: the leak scan catches termIri when it is rendered', propertyNodeList.some((oneNode) => HUB_IDENTIFIER_PATTERN.test(String(oneNode.properties.termIri))));
	// ⟪odite P2b⟫ the Borrowed facet: its subjects follow from THE RULE, read off the data files, never listed by hand here
	const ownHubOf = (oneNode) => {
		const reuseRow = termIriTargetForm.reusedNamespaceByPrefix[oneNode.properties.termNamespace];
		return reuseRow.pairingKind === 'hub' ? reuseRow.targetToken : null;
	};
	const reusedPropertyNodeList = propertyNodeList.filter((oneNode) => reusedStableIdList.indexOf(oneNode.stableId) !== -1);
	const expectedBorrowedIdList = reusedPropertyNodeList.filter((oneNode) => hubPairing.borrowedJudgedHubTokenList.indexOf(ownHubOf(oneNode)) === -1).map((oneNode) => oneNode.stableId).sort();
	harness.equal('scdBorrowedJudgedSubjectIdList.json is exactly the reused terms minus those whose own term belongs to a paired hub (10 - 3 ceterms = 7)', JSON.stringify(borrowedJudgedSubjectIdList.slice().sort()), JSON.stringify(expectedBorrowedIdList));
	harness.equal('the rule holds row by row: no borrowed subject is a term of a hub the facet pairs with', borrowedJudgedSubjectIdList.filter((stableId) => hubPairing.borrowedJudgedHubTokenList.indexOf(ownHubOf(propertyNodeList.find((oneNode) => oneNode.stableId === stableId))) !== -1).join(','), '');
	harness.equal('the Borrowed facet pairs with ctdl only (the CEDS half waits on the new CEDS hub, TQ Q38)', hubPairing.borrowedJudgedHubTokenList.join(','), 'ctdl');
	const borrowedFacet = scdBridging.standardBridging.facetList.find((oneFacet) => oneFacet.facetName === 'Borrowed');
	harness.equal('the Borrowed facet: its pairings, discriminator and scope file', borrowedFacet === undefined ? 'absent' : `${Object.keys(borrowedFacet.pairByHubToken).join('+')}/${borrowedFacet.declarationTemplate.subjectDiscriminator}/${borrowedFacet.declarationTemplate.subjectSource.scopeStableIdListPath}`, 'ctdl/borrowed/bridges/scdBorrowedJudgedSubjectIdList.json');
	harness.equal('the Borrowed facet renders exactly facet \'\'s allow-list', borrowedFacet === undefined ? 'absent' : JSON.stringify(borrowedFacet.subjectRenderingAllowList), JSON.stringify(allowList));
	const borrowedLeakList = propertyNodeList.filter((oneNode) => borrowedJudgedSubjectIdList.indexOf(oneNode.stableId) !== -1).flatMap((oneNode) => allowList.filter((fieldName) => HUB_IDENTIFIER_PATTERN.test(String(oneNode.properties[fieldName] === undefined ? '' : oneNode.properties[fieldName]))).map((fieldName) => `${oneNode.stableId}.${fieldName}`));
	harness.equal('no rendered field of a borrowed subject carries a hub identifier', borrowedLeakList.join(','), '');
	done();
});

sequence.push((done) => {
	harness.section('(c) the walk: the 10 reused terms, each with its raw target; refusals by name');
	const scdNodeList = forgedByToken.scd.nodes;
	// the walking facets: those that declare a walk hook (the judged facets '' and Borrowed carry no hooks)
	const facetNameList = Object.keys(scdBridging.bridgeHooksByFacetName).filter((facetName) => typeof scdBridging.bridgeHooksByFacetName[facetName].walkSourceAssertions === 'function').sort();
	harness.equal('one declared facet per target', facetNameList.join(','), 'CedsReuse,CtdlReuse,CtdlasnCitation,DctermsCitation');
	let walkedText = '';
	facetNameList.forEach((facetName) => walkOf({ facetName, nodeList: scdNodeList }, (walkError, walkResult) => {
		harness.equal(`the ${facetName} walk completes`, walkError, '');
		walkedText += (walkError ? [] : walkResult.assertionList).map((oneAssertion) => `${facetName}:${oneAssertion.subjectIdentity.stableId}>${oneAssertion.tupleFieldValues.canonicalKey}>${oneAssertion.sourcePredicate}`).sort().join('|') + '|';
	}));
	harness.equal('the walked raw targets', walkedText, [
		'CedsReuse:scd:RubricCriterion/category>ceds:P001469>owl:sameAs|CedsReuse:scd:RubricCriterionLevel/score>ceds:P001475>owl:sameAs|',
		'CtdlReuse:scd:CompetencyDefinition/ownedBy>ceterms:ownedBy>owl:sameAs|CtdlReuse:scd:CompetencyFramework/ownedBy>ceterms:ownedBy>owl:sameAs|CtdlReuse:scd:ResourceAssociation/ownedBy>ceterms:ownedBy>owl:sameAs|',
		'CtdlasnCitation:scd:CompetencyDefinition/competencyStatement>ceasn:competencyText>owl:sameAs|CtdlasnCitation:scd:CompetencyDefinition/typeLabel>ceasn:competencyCategory>owl:sameAs|CtdlasnCitation:scd:ResourceAssociation/weight>ceasn:weight>owl:sameAs|CtdlasnCitation:scd:RubricCriterion/weight>ceasn:weight>owl:sameAs|CtdlasnCitation:scd:RubricCriterionLevel/feedback>ceasn:feedback>owl:sameAs|',
		P1B_DCTERMS_EXPECTED_EDGE_TEXT.split('|').map((oneText) => `DctermsCitation:${oneText}`).sort().join('|') + '|',
	].join(''));
	const dctermsStableId = scdNodeList.find((oneNode) => oneNode.properties.termNamespace === 'dcterms').stableId;
	const unlistedNodeList = scdNodeList.map((oneNode) => (oneNode.stableId === dctermsStableId ? { ...oneNode, properties: { ...oneNode.properties, termNamespace: 'foaf' } } : oneNode));
	walkOf({ facetName: 'CtdlReuse', nodeList: unlistedNodeList }, (walkError) => harness.match('a namespace in neither map is REFUSED by name', walkError, new RegExp(`neither reusedNamespaceByPrefix nor notWalkedNamespaceByPrefix: ${dctermsStableId.replace(/[/.]/g, '\\$&')} \\(foaf\\)`)));
	const outsideNodeList = scdNodeList.map((oneNode) => (oneNode.stableId === 'scd:CompetencyDefinition/ownedBy' ? { ...oneNode, properties: { ...oneNode.properties, termIri: 'https://purl.org/ctdl/term/ownedBy' } } : oneNode));
	walkOf({ facetName: 'CtdlReuse', nodeList: outsideNodeList }, (walkError) => harness.match('a termIri outside its namespace IRI is REFUSED by name', walkError, /scd:CompetencyDefinition\/ownedBy.*not a term under that namespace's IRI https:\/\/purl\.org\/ctdl\/terms\/.*refused by name/));
	done();
});

// the run graph: the forged SCD graph beside the forged target standard's graph. CEDS forges 31,886 nodes, which the in-memory graph
// double cannot walk inside the hang guard, so the CEDS target is its forged PROPERTY and OPTION SET nodes (every node a ceds:P…/C…
// raw target can name; no edges among them, which no stableIdTemplate rule reads). CTDL-ASN and CTDL go in whole.
const TARGET_ROLE_LIST_BY_TOKEN = Object.freeze({ ceds: Object.freeze(['DmeProperty', 'DmeOptionSet']) });
const targetNodeListFor = (targetToken) => (TARGET_ROLE_LIST_BY_TOKEN[targetToken] === undefined ? forgedByToken[targetToken].nodes : forgedByToken[targetToken].nodes.filter((oneNode) => TARGET_ROLE_LIST_BY_TOKEN[targetToken].indexOf(oneNode.properties.role) !== -1));
const runGraphFor = ({ scdNodeList, targetToken }) => ({
	nodeList: scdNodeList.map(doubleNodeOf).concat(targetNodeListFor(targetToken).map(doubleNodeOf)),
	edgeList: forgedByToken.scd.edges.map(doubleEdgeOf).concat(TARGET_ROLE_LIST_BY_TOKEN[targetToken] === undefined ? forgedByToken[targetToken].edges.map(doubleEdgeOf) : []),
});

DECLARED_RUN_ROW_LIST.forEach((runRow) => sequence.push((done) => {
	harness.section(`(d) end to end: ${runRow.bridgeName} over the forged SCD and ${runRow.targetStandardName} graphs`);
	declaredRunOf({ graph: runGraphFor({ scdNodeList: forgedByToken.scd.nodes, targetToken: runRow.targetToken }), runRow }, (result) => {
		harness.equal('the run completes (no refusal, no throw)', faultTextOf(result), '');
		harness.ok('the run judged nothing', result.stores !== undefined && result.stores.judgmentCache.getCallCount === 0, result.stores ? `judgment cache get() ${result.stores.judgmentCache.getCallCount}` : 'no stores');
		harness.equal('it writes exactly the expected DECLARED_CORRESPONDENCE edges, each to the exact node, owl:sameAs', edgeTextOf(result), EXPECTED_EDGE_TEXT_BY_BRIDGE_NAME[runRow.bridgeName]);
		harness.equal('every written edge is DECLARED_CORRESPONDENCE', result.graphDouble ? Array.from(new Set(result.graphDouble.state.writtenEdgeList.map((oneEdge) => oneEdge.type))).join(',') : '', 'DECLARED_CORRESPONDENCE');
		const frozenText = lastFrozenTextOf(result);
		const header = frozenText === '' ? null : decisionBlockLib.parseFrozenText(frozenText).block.header;
		harness.equal('the block\'s header.hubName is the target standard', header === null ? null : header.hubName, runRow.targetStandardName);
		const fileList = forensicsFileListOf(result);
		harness.equal(`SSSOM files: ${runRow.pairingKind === 'citation' ? 'none, and one declared absence' : 'one, as every hub pairing'}`, `${fileList.filter((oneFile) => /\.sssom\.tsv$/.test(oneFile)).length}/${fileList.filter((oneFile) => /\.noSssom\.json$/.test(oneFile)).length}`, runRow.pairingKind === 'citation' ? '0/1' : '1/0');
		done();
	});
}));

sequence.push((done) => {
	harness.section('(e) the injected fault: a ceasn termIri one character off orphans, never lands on a near match');
	const faultedNodeList = forgedByToken.scd.nodes.map((oneNode) => (oneNode.stableId === 'scd:CompetencyDefinition/competencyStatement' ? { ...oneNode, properties: { ...oneNode.properties, termIri: 'https://purl.org/ctdlasn/terms/competencyTex' } } : oneNode));
	const runRow = DECLARED_RUN_ROW_LIST[0];
	declaredRunOf({ graph: runGraphFor({ scdNodeList: faultedNodeList, targetToken: runRow.targetToken }), runRow }, (result) => {
		harness.equal('the run completes', faultTextOf(result), '');
		harness.equal('the faulted term writes NO edge; the other four land unchanged', edgeTextOf(result), EXPECTED_EDGE_TEXT_BY_BRIDGE_NAME[runRow.bridgeName].split('|').filter((oneText) => !oneText.startsWith('scd:CompetencyDefinition/competencyStatement>')).join('|'));
		harness.match('the frozen block names the orphan by its raw target', lastFrozenTextOf(result), /ceasn:competencyTex"/);
		done();
	});
});

// (f) a data file that names a pairing the code cannot compose is REFUSED BY NAME when the bundle loads, never composed into a
// half-formed facet: each case loads scdBridging in a CHILD process whose require cache holds a faulted copy of scdTermIriTargetForm.json
const loadRefusalOf = (mutateTargetForm) => {
	const childScript = [
		`const targetFormPath = ${JSON.stringify(path.join(BRIDGES_DIR_PATH, 'scdTermIriTargetForm.json'))};`,
		'const faultedForm = JSON.parse(require(\'fs\').readFileSync(targetFormPath, \'utf8\'));',
		`(${mutateTargetForm.toString()})(faultedForm);`,
		'require.cache[targetFormPath] = { id: targetFormPath, filename: targetFormPath, loaded: true, exports: faultedForm };',
		`require(${JSON.stringify(path.join(BRIDGES_DIR_PATH, 'scdBridging'))});`,
		'process.stdout.write(\'LOADED\');',
	].join('\n');
	const childResult = require('child_process').spawnSync(process.execPath, ['-e', childScript], { encoding: 'utf8' });
	return `${childResult.stdout}${childResult.stderr}`;
};
sequence.push((done) => {
	harness.section('(f) a data file naming a pairing the code cannot compose is refused by name when the bundle loads');
	harness.equal('the shipped data file loads', loadRefusalOf((form) => { void form; }), 'LOADED');
	harness.match('a citation row whose target has NO citation rule list is refused by name', loadRefusalOf((form) => { delete form.citationTargetRuleListByTargetToken.ctdlasn; }), /scdBridging: .*ceasn.*citation.*'ctdlasn'.*citationTargetRuleListByTargetToken/);
	harness.match('a row naming an unknown pairing kind is refused by name', loadRefusalOf((form) => { form.reusedNamespaceByPrefix.ceds.pairingKind = 'crosswalk'; }), /scdBridging: .*ceds.*pairingKind 'crosswalk'.*hub.*citation/);
	done();
});

const runSequence = (index) => (index >= sequence.length ? harness.report() : sequence[index](() => runSequence(index + 1)));
runSequence(0);
