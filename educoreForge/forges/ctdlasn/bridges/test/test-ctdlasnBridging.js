#!/usr/bin/env node
'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: CTDL-ASN's judged facet (odite P2b, WORKORDER-P2b-ctdlJudging-120326): its subjects follow THE RULE, its view is hygienic
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     (a) composition: forges/ctdlasn/bridges composes exactly two bridges, the declared ctdlasnCtdlDeclaredCorrespondence and the judged
         ctdlasnJudgedCtdlDerivedPlugin; the judged facet pairs with ctdl only (no CEDS pairing: the CEDS half waits on the new CEDS hub,
         TQ Q38) and retrieves by cosineTopK-v1, k 40, floor 0.3 (the CTDL-ASN forge makes no text nodes)
     (b) the judged subject set is every forged CtdlasnProperty minus the terms the declared facet links to a CTDL term, because a row is
         not judged to the hub whose own term it is (93 = 97 - 4); derived here from the declared facet's own walk over the forged graph
     (c) the judge's view: the allow-list renders none of uri, stableId, crossRefs, searchText; no rendered field of a subject carries a
         hub identifier (the twin: crossRefs, were it rendered, would); and no rendered field matches the PAIRED HUB'S OWN prompt
         identifier scan (ctdlHubBridging promptIdentifierScan, which counts ceasn: CURIEs too and refuses the whole run on one hit;
         the subject side is never rewritten). Measured in the P2b rehearsal: four usageNotes name a sibling ceasn: term, so
         usageNote is not rendered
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
const BUNDLE_DIR_PATH = path.join(FORGES_DIR_PATH, 'ctdlasn');
const BRIDGES_DIR_PATH = path.join(BUNDLE_DIR_PATH, 'bridges');
const pluginRegistryLib = require(path.join(TREE_ROOT, 'lib', 'bridge-framework', 'pluginRegistry'));
const ctdlasnBridging = require(path.join(BRIDGES_DIR_PATH, 'ctdlasnBridging'));
const hubPairing = require(path.join(BRIDGES_DIR_PATH, 'ctdlasnHubPairing.json'));
const judgedSubjectIdList = require(path.join(BRIDGES_DIR_PATH, 'ctdlasnJudgedSubjectIdList.json'));
const { hubBridging: ctdlHubBridging } = require(path.join(FORGES_DIR_PATH, 'ctdl', 'lib', 'ctdlHubBridging.js'));

const JUDGED_FACET_NAME = 'Judged';
const DECLARED_FACET_NAME = '';
const EXCLUDED_FIELD_LIST = Object.freeze(['uri', 'stableId', 'crossRefs', 'searchText', 'changeHistoryUrl']);
const HUB_IDENTIFIER_PATTERN = /\b(?:ceds|ceterms|qdata):|\b[PC]\d{6}\b|CEDStandards|purl\.org\/ctdl\/terms|credential engine/i;

const parserDescriptorValueOf = (name) => (fs.readFileSync(path.join(BUNDLE_DIR_PATH, 'parserDescriptor.ini'), 'utf8').match(new RegExp(`^${name}=(.*)$`, 'm')) || [])[1];
const sourceReaderOver = (nodeList) => ({
	readSourceNodes: ({ roleList }, callback) => callback('', nodeList.filter((oneNode) => roleList.indexOf(oneNode.properties.role) !== -1).map((oneNode) => ({ stableId: oneNode.stableId, labels: oneNode.labels, properties: oneNode.properties }))),
});
const silentXLog = { status: () => {}, error: () => {} };

// ---------------------------------------------------------------------------------------------------------------------------
harness.section('(a) composition: the declared bridge and the judged one, ctdl only');
const registry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: FORGES_DIR_PATH });
const ctdlasnEntryList = Object.keys(registry.entryByBridgeName).sort().map((bridgeName) => registry.entryByBridgeName[bridgeName]).filter((oneEntry) => oneEntry.standardKey === 'ctdlasn');
harness.equal('the CTDL-ASN bridges, their target and basis', ctdlasnEntryList.map((oneEntry) => `${oneEntry.bridgeName}:${oneEntry.targetHub}:${oneEntry.bridgeDeclaration.matchBasis}`).join(','), 'ctdlasnCtdlDeclaredCorrespondence:ctdl:declared,ctdlasnJudgedCtdlDerivedPlugin:ctdl:derived');
harness.equal('the judged facet pairs with ctdl only (TQ Q38: the CEDS half waits on the new CEDS hub)', hubPairing.judgedHubTokenList.join(','), 'ctdl');
const judgedFacet = ctdlasnBridging.standardBridging.facetList.find((oneFacet) => oneFacet.facetName === JUDGED_FACET_NAME);
harness.equal('the judged facet\'s pairings are exactly the data file\'s', judgedFacet === undefined ? 'absent' : Object.keys(judgedFacet.pairByHubToken).sort().join(','), hubPairing.judgedHubTokenList.slice().sort().join(','));
const judgedEntryList = ctdlasnEntryList.filter((oneEntry) => oneEntry.bridgeDeclaration.matchBasis === 'derived');
harness.equal('it retrieves by cosineTopK-v1, k 40, floor 0.3 (no text nodes)', judgedEntryList.map((oneEntry) => `${oneEntry.bridgeDeclaration.candidateRetrieval.method}/${oneEntry.bridgeDeclaration.candidateRetrieval.k}/${oneEntry.bridgeDeclaration.candidateRetrieval.floor}`).join(','), 'cosineTopK-v1/40/0.3');
harness.equal('its subjects come from the scope file, label CtdlasnProperty', judgedFacet === undefined ? 'absent' : `${judgedFacet.declarationTemplate.subjectSource.label}/${judgedFacet.declarationTemplate.subjectSource.scopeStableIdListPath}`, 'CtdlasnProperty/bridges/ctdlasnJudgedSubjectIdList.json');
// ⟪odite P2b Option B, TQ Q41⟫ seven recipes of record (six GOLD) name ctdlasn with no facet and mean its DECLARED links; the standard
// says so as data, and a bare row may never pick up judging
const omittedFacet = ctdlasnBridging.standardBridging.facetList.find((oneFacet) => oneFacet.facetName === ctdlasnBridging.standardBridging.recipeOmittedFacetName);
harness.equal('a recipe that names no ctdlasn facet means facet \'\' (recipeOmittedFacetName)', JSON.stringify(ctdlasnBridging.standardBridging.recipeOmittedFacetName), '""');
harness.equal('that facet is the declared one, never Judged', omittedFacet === undefined ? 'absent' : `${JSON.stringify(omittedFacet.facetName)}:${omittedFacet.declarationTemplate.matchBasis}`, '"":declared');

const forgeResultHolder = {};
const sequence = [];
sequence.push((done) => {
	const sourcePath = path.join(BUNDLE_DIR_PATH, 'assets', 'standardSourceData', parserDescriptorValueOf('defaultSnapshot'), parserDescriptorValueOf('sourceFile'));
	require(path.join(BUNDLE_DIR_PATH, parserDescriptorValueOf('entryModule')))({ embedder: null }).forge({ sourcePath, owner: moduleName, skipEmbedding: true }, (forgeError, forgeResult) => {
		harness.equal('the ctdlasn forge, in process', String(forgeError || ''), '');
		forgeResultHolder.nodeList = forgeError ? [] : forgeResult.nodes;
		done();
	});
});

sequence.push((done) => {
	harness.section('(b) the judged subject set: every CtdlasnProperty but the declared CTDL identities (THE RULE)');
	const propertyNodeList = forgeResultHolder.nodeList.filter((oneNode) => oneNode.labels.indexOf('CtdlasnProperty') !== -1);
	ctdlasnBridging.bridgeHooksByFacetName[DECLARED_FACET_NAME].walkSourceAssertions({ sourceChannelPathByKey: {}, sourceReader: sourceReaderOver(forgeResultHolder.nodeList), xLog: silentXLog }, (walkError, walkResult) => {
		harness.equal('the declared facet\'s walk completes', walkError, '');
		const declaredIdentityIdList = (walkError ? [] : walkResult.assertionList).map((oneAssertion) => oneAssertion.subjectIdentity.stableId).filter((stableId, index, list) => list.indexOf(stableId) === index).sort();
		const expectedSubjectIdList = propertyNodeList.map((oneNode) => oneNode.stableId).filter((stableId) => declaredIdentityIdList.indexOf(stableId) === -1).sort();
		harness.equal('97 properties, 4 declared CTDL identities, 93 judged', `${propertyNodeList.length}/${declaredIdentityIdList.length}/${judgedSubjectIdList.length}`, '97/4/93');
		harness.equal('ctdlasnJudgedSubjectIdList.json is exactly every CtdlasnProperty minus the declared CTDL identities', JSON.stringify(judgedSubjectIdList.slice().sort()), JSON.stringify(expectedSubjectIdList));
		// the SSSOM exporter refuses, by name, a subject whose stableId begins with none of the declared subject CURIE prefixes (RULING BR2)
		const declaredPrefixList = judgedFacet === undefined ? [] : [judgedFacet.declarationTemplate.subjectCuriePrefix].concat(judgedFacet.declarationTemplate.additionalSubjectCuriePrefixList || []);
		harness.equal('every judged subject begins with a declared subject CURIE prefix (else the SSSOM export refuses)', judgedSubjectIdList.filter((stableId) => !declaredPrefixList.some((onePrefix) => stableId.indexOf(`${onePrefix}:`) === 0)).join(','), '');
		harness.equal('the rule holds row by row: no judged subject is declared to be a CTDL term', judgedSubjectIdList.filter((stableId) => declaredIdentityIdList.indexOf(stableId) !== -1).join(','), '');
		done();
	});
});

sequence.push((done) => {
	harness.section('(c) the judge\'s view (critique F9)');
	const allowList = judgedFacet === undefined ? [] : judgedFacet.subjectRenderingAllowList;
	harness.equal('the allow-list renders none of the excluded fields', allowList.filter((fieldName) => EXCLUDED_FIELD_LIST.indexOf(fieldName) !== -1).join(','), '');
	const subjectNodeList = forgeResultHolder.nodeList.filter((oneNode) => judgedSubjectIdList.indexOf(oneNode.stableId) !== -1);
	harness.equal('every listed subject is a forged CtdlasnProperty', `${subjectNodeList.filter((oneNode) => oneNode.labels.indexOf('CtdlasnProperty') !== -1).length}`, `${judgedSubjectIdList.length}`);
	const fieldTextOf = (oneNode, fieldName) => {
		const fieldValue = oneNode.properties[fieldName];
		return typeof fieldValue === 'string' ? fieldValue : JSON.stringify(fieldValue === undefined ? '' : fieldValue);
	};
	const leakList = subjectNodeList.flatMap((oneNode) => allowList.filter((fieldName) => HUB_IDENTIFIER_PATTERN.test(fieldTextOf(oneNode, fieldName))).map((fieldName) => `${oneNode.stableId}.${fieldName}`));
	harness.equal('no rendered field of a judged subject carries a hub identifier', leakList.join(','), '');
	const hubPatternList = ctdlHubBridging.promptIdentifierScan.identifierPatternList.map((onePattern) => ({ patternName: onePattern.patternName, pattern: new RegExp(onePattern.regexSource) }));
	const scanHitList = subjectNodeList.flatMap((oneNode) => allowList.flatMap((fieldName) => hubPatternList.filter((onePattern) => onePattern.pattern.test(fieldTextOf(oneNode, fieldName))).map((onePattern) => `${oneNode.stableId}.${fieldName}~${onePattern.patternName}`)));
	harness.equal('no rendered field of a judged subject trips the CTDL hub\'s own prompt identifier scan (one hit refuses the run)', scanHitList.join(','), '');
	harness.ok('twin: the hub scan catches usageNote if it were rendered', subjectNodeList.some((oneNode) => hubPatternList.some((onePattern) => onePattern.pattern.test(fieldTextOf(oneNode, 'usageNote')))));
	harness.ok('twin: the leak scan catches crossRefs if it were rendered', forgeResultHolder.nodeList.some((oneNode) => HUB_IDENTIFIER_PATTERN.test(fieldTextOf(oneNode, 'crossRefs'))));
	done();
});

const runSequence = (index) => (index >= sequence.length ? harness.report() : sequence[index](() => runSequence(index + 1)));
runSequence(0);
