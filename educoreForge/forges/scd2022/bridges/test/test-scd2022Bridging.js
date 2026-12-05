#!/usr/bin/env node
'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: the SCD edition pairing (odite P1c, rulings R4 to R6): each 2022 row edc:revisedAs its draft row, exact or orphan
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     (a) composition: forges/scd2022/bridges composes exactly ONE bridge, the declared citation ScdEdition toward scd, predicate
         edc:revisedAs, its mappingProvider naming EDUcore as the asserting party (R5)
     (b) the predicate: edc:revisedAs is a registered EDUcore vocabulary term (lib/edc-uri/uriScheme.json), with its definition
     (c) the walk over the forged 2022 graph: exactly the 58-row roster pinned below (6 classes, 42 properties, 2 option sets, 8 option
         values), each raw target the scd: node of the same class and alias; the roster was measured by the P1c survey's scratch parser
         (evidence/measure-2022-vs-draft.out), not read back from the bridge
     (d) end to end over the REAL forged SCD-2022 and SCD graphs: 58 DECLARED_CORRESPONDENCE edges, each to the exact draft node, 0
         orphans, nothing judged, declaredBy SCD-2022 (the door's rule), the draft-side leftovers exactly 50 properties and 8 namespaces
     (e) the injected fault: a 2022 property whose raw target is one character off ORPHANS (named in the frozen block), never a near match
     (f) a pairing file the code cannot compose is REFUSED BY NAME when the bundle loads
     (g) label-prefix leakage: no SCD judged or derived facet takes an Scd2022* node as a subject (measured as a count, expected 0)
     Pure: no Docker, no network, no judge.
EXIT STATUS
     0 all assertions passed;  1 otherwise (and 1 until forges/scd2022/bridges is built).
`;
require('../../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const path = require('path');

const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..');
const FORGES_DIR_PATH = path.join(TREE_ROOT, 'forges');
const BRIDGES_DIR_PATH = path.join(FORGES_DIR_PATH, 'scd2022', 'bridges');
const BRIDGING_PATH = path.join(BRIDGES_DIR_PATH, 'scd2022Bridging.js');
const PAIRING_PATH = path.join(BRIDGES_DIR_PATH, 'scd2022EditionPairing.json');
const FRAMEWORK_TEST_DIR = path.join(TREE_ROOT, 'lib', 'bridge-framework', 'test');
const pluginRegistryLib = require(path.join(TREE_ROOT, 'lib', 'bridge-framework', 'pluginRegistry'));
const decisionBlockLib = require(path.join(TREE_ROOT, 'lib', 'bridge-framework', 'decisionBlock'));
const assertionIdentity = require(path.join(TREE_ROOT, 'lib', 'edc-uri', 'assertionIdentity'));
const uriScheme = require(path.join(TREE_ROOT, 'lib', 'edc-uri', 'uriScheme.json'));
const toyBridgeScenario = require(path.join(FRAMEWORK_TEST_DIR, 'testSupport', 'toyBridgeScenario'));

const BRIDGE_NAME = 'scd2022ScdEditionScdDeclaredCorrespondence';
const PREDICATE_CURIE = 'edc:revisedAs';
// THE ROSTER (ruling R6): the 58 pairs the P1c survey's scratch parser measured (evidence/measure-2022-vs-draft.out lines 553 to 620),
// written as the 2022 row's path below its prefix. A drift on either side reds this list.
const ROSTER_PATH_LIST = Object.freeze([
	'CompetencyDefinition', 'CompetencyFramework', 'ResourceAssociation', 'Rubric', 'RubricCriterion', 'RubricCriterionLevel',
	'CompetencyDefinition/competencyStatement', 'CompetencyDefinition/id', 'CompetencyDefinition/competencyLevel', 'CompetencyDefinition/description',
	'CompetencyDefinition/hasCompetencyFramework', 'CompetencyDefinition/hasCriterion', 'CompetencyDefinition/name', 'CompetencyDefinition/referenceCode',
	'CompetencyDefinition/resourceAssociation', 'CompetencyDefinition/type', 'CompetencyDefinition/typeLabel',
	'CompetencyFramework/id', 'CompetencyFramework/name', 'CompetencyFramework/description', 'CompetencyFramework/hasCompetencyDefinition',
	'CompetencyFramework/hasRubric', 'CompetencyFramework/originalFramework', 'CompetencyFramework/resourceAssociation',
	'ResourceAssociation/associationType', 'ResourceAssociation/destination', 'ResourceAssociation/id', 'ResourceAssociation/source',
	'ResourceAssociation/hasCompetencyFramework', 'ResourceAssociation/weight',
	'Rubric/id', 'Rubric/description', 'Rubric/method', 'Rubric/name', 'Rubric/rubricCriterion',
	'RubricCriterion/id', 'RubricCriterion/name', 'RubricCriterion/category', 'RubricCriterion/description', 'RubricCriterion/position',
	'RubricCriterion/rubricCriterionLevel', 'RubricCriterion/weight',
	'RubricCriterionLevel/id', 'RubricCriterionLevel/name', 'RubricCriterionLevel/description', 'RubricCriterionLevel/feedback',
	'RubricCriterionLevel/position', 'RubricCriterionLevel/score',
	'ResourceAssociation/associationType/vocab', 'Rubric/method/vocab',
	'ResourceAssociation/associationType/vocab/conformsTo', 'ResourceAssociation/associationType/vocab/hasMember', 'ResourceAssociation/associationType/vocab/hasPart',
	'ResourceAssociation/associationType/vocab/hasSubframework', 'ResourceAssociation/associationType/vocab/isSupportedBy', 'ResourceAssociation/associationType/vocab/requires',
	'Rubric/method/vocab/automated', 'Rubric/method/vocab/manual',
]);
const EXPECTED_EDGE_TEXT = ROSTER_PATH_LIST.map((rowPath) => `scd2022:${rowPath}>scd:${rowPath}>${PREDICATE_CURIE}`).sort().join('|');
// the draft-side leftovers (SURVEY §4): 50 draft properties and the 8 namespace nodes have no 2022 row; the root is never a pair
const EXPECTED_LEFTOVER_COUNT_BY_ROLE = Object.freeze({ DmeProperty: 50, DmeStandardRoot: 1, DmeSupport: 8 });

const isBridgingPresent = fs.existsSync(BRIDGING_PATH) && fs.existsSync(PAIRING_PATH);
const absenceText = 'not checked: forges/scd2022/bridges is not built (scd2022Bridging.js or scd2022EditionPairing.json absent)';
const scd2022Bridging = isBridgingPresent ? require(BRIDGING_PATH) : null;

const parserDescriptorValueOf = ({ token, name }) => (fs.readFileSync(path.join(FORGES_DIR_PATH, token, 'parserDescriptor.ini'), 'utf8').match(new RegExp(`^${name}=(.*)$`, 'm')) || [])[1];
const forgedStandardOf = ({ token }, callback) => {
	const bundleDirPath = path.join(FORGES_DIR_PATH, token);
	const sourcePath = path.join(bundleDirPath, 'assets', 'standardSourceData', parserDescriptorValueOf({ token, name: 'defaultSnapshot' }), parserDescriptorValueOf({ token, name: 'sourceFile' }));
	require(path.join(bundleDirPath, parserDescriptorValueOf({ token, name: 'entryModule' })))({ embedder: null }).forge({ sourcePath, owner: moduleName, skipEmbedding: true }, callback);
};
const doubleNodeOf = (oneNode) => ({ stableId: oneNode.stableId, labels: oneNode.labels.slice(), properties: { ...oneNode.properties, stableId: oneNode.stableId } });
const doubleEdgeOf = (oneEdge) => ({ fromStableId: oneEdge.fromRef.id, toStableId: oneEdge.toRef.id, type: oneEdge.type, properties: { ...(oneEdge.properties || {}) } });
const writtenEdgeListOf = (result) => (result.graphDouble ? result.graphDouble.state.writtenEdgeList : []);
const edgeTextOf = (result) => writtenEdgeListOf(result).map((oneEdge) => `${oneEdge.fromStableId}>${oneEdge.toStableId}>${oneEdge.properties.sourcePredicate}`).sort().join('|');
const faultTextOf = (result) => String(result.runError || result.constructionError || result.thrownFromRun || '');
const lastFrozenTextOf = (result) => {
	const rowList = result.stores ? result.stores.decisionStore.rowList : [];
	return rowList.length === 0 ? '' : rowList[rowList.length - 1].frozenText;
};
const forensicsFileListOf = (result) => {
	const baseDirPath = result.stores && result.stores.matchForensics ? result.stores.matchForensics.baseDirPath : null;
	if (baseDirPath === null || !fs.existsSync(baseDirPath)) {
		return [];
	}
	return fs.readdirSync(baseDirPath).reduce((soFar, pairDirName) => soFar.concat(fs.statSync(path.join(baseDirPath, pairDirName)).isDirectory() ? fs.readdirSync(path.join(baseDirPath, pairDirName)).map((fileName) => path.join(baseDirPath, pairDirName, fileName)) : []), []);
};

const declaredRunOf = ({ graph }, callback) => {
	const scenario = toyBridgeScenario.makeScenario();
	scenario.forgesDirOverride = FORGES_DIR_PATH;
	scenario.graph = graph;
	scenario.hangGuardMs = 120000;
	scenario.spec = {
		inGraph: { graphName: 'DEV_scd2022BridgingDouble' },
		bridge: BRIDGE_NAME,
		source: 'scd2022',
		hub: 'scd',
		applyLabel: 'BridgedRelation',
		rebridge: true,
		config: { limit: undefined, offset: undefined, sourceStandard: 'scd2022', sourceStandardName: 'SCD-2022', sourceVersion: '1484.20.3-2022, open-source Markdown (scd-staging fbf2a0f6)', hubVersion: 'current', hubStandardName: 'SCD', pairWith: undefined, pairWithVersion: undefined, familyStandards: ['scd2022'], pairingKind: 'citation' },
	};
	toyBridgeScenario.runScenario(scenario, (unusedError, result) => callback(result));
};
const sourceReaderOver = (nodeList) => ({
	readSourceNodes: ({ roleList }, callback) => callback('', nodeList.filter((oneNode) => roleList.indexOf(oneNode.properties.role) !== -1).map((oneNode) => ({ stableId: oneNode.stableId, labels: oneNode.labels, properties: oneNode.properties }))),
});
const silentXLog = { status: () => {}, error: () => {} };

// ---------------------------------------------------------------------------------------------------------------------------
const COMPOSITION_LABEL_LIST = Object.freeze(['a_composition the SCD-2022 bridges, their target, basis and pairing kind', 'a_predicate the bridge states edc:revisedAs and nothing else', 'a_provider the mappingProvider names EDUcore as the asserting party (R5)']);
harness.section('(a) composition: exactly one SCD-2022 bridge, the declared ScdEdition citation');
if (!isBridgingPresent) {
	COMPOSITION_LABEL_LIST.forEach((oneLabel) => harness.ok(oneLabel, false, absenceText));
} else {
	const registry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: FORGES_DIR_PATH });
	const entryList = Object.keys(registry.entryByBridgeName).sort().map((bridgeName) => registry.entryByBridgeName[bridgeName]).filter((oneEntry) => oneEntry.standardKey === 'scd2022');
	harness.equal(COMPOSITION_LABEL_LIST[0], entryList.map((oneEntry) => `${oneEntry.bridgeName}:${oneEntry.targetHub}:${oneEntry.bridgeDeclaration.matchBasis}:${oneEntry.bridgeDeclaration.pairingKind === undefined ? 'hub' : oneEntry.bridgeDeclaration.pairingKind}`).join(','), `${BRIDGE_NAME}:scd:declared:citation`);
	harness.equal(COMPOSITION_LABEL_LIST[1], entryList.map((oneEntry) => oneEntry.bridgeDeclaration.predicateSource.predicateList.join('+')).join(','), PREDICATE_CURIE);
	const provider = entryList.length === 1 ? entryList[0].bridgeDeclaration.mappingProvider : undefined;
	harness.ok(COMPOSITION_LABEL_LIST[2], provider !== undefined && /EDUcore/.test(provider.verifiedBy.note) && /declaredBy/.test(provider.verifiedBy.note), JSON.stringify(provider));
}

harness.section('(b) the predicate is a registered EDUcore vocabulary term');
const vocabularyTermKind = uriScheme.kindList.find((oneKind) => oneKind.kind === 'vocabularyTerm');
const termNameList = vocabularyTermKind === undefined ? [] : vocabularyTermKind.closedValueListByPartName.termName;
harness.ok('b_term revisedAs is in the vocabularyTerm closed list', termNameList.indexOf('revisedAs') !== -1, JSON.stringify(termNameList));
harness.match('b_definition revisedAs has its definition, asserted by EDUcore, no SKOS match and no shared IRI', String((uriScheme.vocabularyTermDefinitionByName || {}).revisedAs), /EDUcore.*no SKOS match/);
const predicateRead = assertionIdentity.predicateIriFor(PREDICATE_CURIE);
harness.equal('b_iri edc:revisedAs expands to https://w3id.org/EDUcore/revisedAs', predicateRead && predicateRead.iri, 'https://w3id.org/EDUcore/revisedAs');

// ---------------------------------------------------------------------------------------------------------------------------
const sequence = [];
const forgedByToken = {};
['scd2022', 'scd'].forEach((token) => sequence.push((done) => forgedStandardOf({ token }, (forgeError, forgeResult) => {
	harness.equal(`the ${token} forge, in process`, String(forgeError || ''), '');
	forgedByToken[token] = forgeResult;
	done();
})));

const WALK_LABEL_LIST = Object.freeze(['c_walk the walk completes', 'c_roster the walked pairs are exactly the 58-row roster, each with its raw target and edc:revisedAs', 'c_roster the roster is 6 classes, 42 properties, 2 option sets, 8 option values']);
sequence.push((done) => {
	harness.section('(c) the walk: the 58-row roster, each with its raw target');
	if (!isBridgingPresent || forgedByToken.scd2022 === undefined) {
		WALK_LABEL_LIST.forEach((oneLabel) => harness.ok(oneLabel, false, absenceText));
		done();
		return;
	}
	scd2022Bridging.bridgeHooksByFacetName.ScdEdition.walkSourceAssertions({ sourceChannelPathByKey: {}, sourceReader: sourceReaderOver(forgedByToken.scd2022.nodes), xLog: silentXLog }, (walkError, walkResult) => {
		harness.equal(WALK_LABEL_LIST[0], walkError, '');
		const walkedText = (walkError ? [] : walkResult.assertionList).map((oneAssertion) => `${oneAssertion.subjectIdentity.stableId}>${oneAssertion.tupleFieldValues.canonicalKey}>${oneAssertion.sourcePredicate}`).sort().join('|');
		harness.equal(WALK_LABEL_LIST[1], walkedText, EXPECTED_EDGE_TEXT);
		const roleCountText = ['DmeClass', 'DmeProperty', 'DmeOptionSet', 'DmeOptionValue'].map((oneRole) => forgedByToken.scd2022.nodes.filter((oneNode) => oneNode.role === oneRole && ROSTER_PATH_LIST.indexOf(oneNode.stableId.replace(/^scd2022:/, '')) !== -1).length).join('/');
		harness.equal(WALK_LABEL_LIST[2], `${roleCountText}/${ROSTER_PATH_LIST.length}`, '6/42/2/8/58');
		done();
	});
});

const runGraphFor = ({ scd2022NodeList }) => ({
	nodeList: scd2022NodeList.map(doubleNodeOf).concat(forgedByToken.scd.nodes.map(doubleNodeOf)),
	edgeList: forgedByToken.scd2022.edges.map(doubleEdgeOf).concat(forgedByToken.scd.edges.map(doubleEdgeOf)),
});
const RUN_LABEL_LIST = Object.freeze([
	'd_run the run completes (no refusal, no throw)', 'd_run the run judged nothing', 'd_edges exactly the 58 roster edges, each to the exact draft node, edc:revisedAs',
	'd_edges every written edge is DECLARED_CORRESPONDENCE', 'd_door each edge says declaredBy SCD-2022 and subjectSource SCD-2022 (the door\'s rule, R5)',
	'd_block the block names SCD as its target and no orphan', 'd_sssom no SSSOM file, one declared absence (a citation)', 'd_leftovers the draft nodes no edge reaches: 50 properties, 8 namespaces, the root',
]);
sequence.push((done) => {
	harness.section(`(d) end to end: ${BRIDGE_NAME} over the forged SCD-2022 and SCD graphs`);
	if (!isBridgingPresent || forgedByToken.scd2022 === undefined) {
		RUN_LABEL_LIST.forEach((oneLabel) => harness.ok(oneLabel, false, absenceText));
		done();
		return;
	}
	declaredRunOf({ graph: runGraphFor({ scd2022NodeList: forgedByToken.scd2022.nodes }) }, (result) => {
		harness.equal(RUN_LABEL_LIST[0], faultTextOf(result), '');
		harness.ok(RUN_LABEL_LIST[1], result.stores !== undefined && result.stores.judgmentCache.getCallCount === 0, result.stores ? `judgment cache get() ${result.stores.judgmentCache.getCallCount}` : 'no stores');
		harness.equal(RUN_LABEL_LIST[2], edgeTextOf(result), EXPECTED_EDGE_TEXT);
		harness.equal(RUN_LABEL_LIST[3], Array.from(new Set(writtenEdgeListOf(result).map((oneEdge) => oneEdge.type))).join(','), 'DECLARED_CORRESPONDENCE');
		harness.equal(RUN_LABEL_LIST[4], Array.from(new Set(writtenEdgeListOf(result).map((oneEdge) => `${oneEdge.properties.declaredBy}/${oneEdge.properties.subjectSource}`))).join(','), 'SCD-2022/SCD-2022');
		const frozenText = lastFrozenTextOf(result);
		const header = frozenText === '' ? null : decisionBlockLib.parseFrozenText(frozenText).block.header;
		harness.ok(RUN_LABEL_LIST[5], header !== null && header.hubName === 'SCD' && !/orphan[^"]*"scd:/i.test(frozenText), header === null ? 'no block' : `hubName ${header.hubName}`);
		const fileList = forensicsFileListOf(result);
		harness.equal(RUN_LABEL_LIST[6], `${fileList.filter((oneFile) => /\.sssom\.tsv$/.test(oneFile)).length}/${fileList.filter((oneFile) => /\.noSssom\.json$/.test(oneFile)).length}`, '0/1');
		const reachedStableIdSet = new Set(writtenEdgeListOf(result).map((oneEdge) => oneEdge.toStableId));
		const leftoverCountByRole = forgedByToken.scd.nodes.filter((oneNode) => !reachedStableIdSet.has(oneNode.stableId)).reduce((byRole, oneNode) => ({ ...byRole, [oneNode.role]: (byRole[oneNode.role] || 0) + 1 }), {});
		harness.equal(RUN_LABEL_LIST[7], JSON.stringify(leftoverCountByRole, Object.keys(leftoverCountByRole).sort()), JSON.stringify(EXPECTED_LEFTOVER_COUNT_BY_ROLE, Object.keys(EXPECTED_LEFTOVER_COUNT_BY_ROLE).sort()));
		done();
	});
});

const FAULT_LABEL_LIST = Object.freeze(['e_fault the run completes', 'e_fault the faulted row writes NO edge; the other 57 land unchanged', 'e_fault the frozen block names the orphan by its raw target']);
sequence.push((done) => {
	harness.section('(e) the injected fault: a 2022 row one character off orphans, never lands on a near match');
	if (!isBridgingPresent || forgedByToken.scd2022 === undefined) {
		FAULT_LABEL_LIST.forEach((oneLabel) => harness.ok(oneLabel, false, absenceText));
		done();
		return;
	}
	// the row is re-keyed in the double only (its raw target follows its stableId): scd2022:Rubric/nam has no draft twin
	const faultedNodeList = forgedByToken.scd2022.nodes.map((oneNode) => (oneNode.stableId === 'scd2022:Rubric/name' ? { ...oneNode, stableId: 'scd2022:Rubric/nam', properties: { ...oneNode.properties, _id: 'scd2022:Rubric/nam', scd2022StableId: 'scd2022:Rubric/nam', name: 'nam' } } : oneNode));
	declaredRunOf({ graph: runGraphFor({ scd2022NodeList: faultedNodeList }) }, (result) => {
		harness.equal(FAULT_LABEL_LIST[0], faultTextOf(result), '');
		harness.equal(FAULT_LABEL_LIST[1], edgeTextOf(result), EXPECTED_EDGE_TEXT.split('|').filter((oneText) => !oneText.startsWith('scd2022:Rubric/name>')).join('|'));
		harness.match(FAULT_LABEL_LIST[2], lastFrozenTextOf(result), /scd:Rubric\/nam"/);
		done();
	});
});

// (f) a pairing file that names a rule the code cannot compose is refused by name when the bundle loads (a child process holds the
// faulted copy of scd2022EditionPairing.json in its require cache)
const loadRefusalOf = (mutatePairing) => {
	const childScript = [
		`const pairingPath = ${JSON.stringify(PAIRING_PATH)};`,
		'const faultedPairing = JSON.parse(require(\'fs\').readFileSync(pairingPath, \'utf8\'));',
		`(${mutatePairing.toString()})(faultedPairing);`,
		'require.cache[pairingPath] = { id: pairingPath, filename: pairingPath, loaded: true, exports: faultedPairing };',
		`require(${JSON.stringify(BRIDGING_PATH)});`,
		'process.stdout.write(\'LOADED\');',
	].join('\n');
	const childResult = require('child_process').spawnSync(process.execPath, ['-e', childScript], { encoding: 'utf8' });
	return `${childResult.stdout}${childResult.stderr}`;
};
const LOAD_LABEL_LIST = Object.freeze(['f_load the shipped pairing file loads', 'f_load a subject prefix the identity rule does not mint is refused by name', 'f_load a predicate other than edc:revisedAs is refused by name', 'f_load a pairing with no citation rule list is refused by name']);
sequence.push((done) => {
	harness.section('(f) a pairing file the code cannot compose is refused by name when the bundle loads');
	if (!isBridgingPresent) {
		LOAD_LABEL_LIST.forEach((oneLabel) => harness.ok(oneLabel, false, absenceText));
		done();
		return;
	}
	harness.equal(LOAD_LABEL_LIST[0], loadRefusalOf((pairing) => { void pairing; }), 'LOADED');
	harness.match(LOAD_LABEL_LIST[1], loadRefusalOf((pairing) => { pairing.subjectStableIdPrefix = 'scd22:'; }), /scd2022Bridging: .*subjectStableIdPrefix 'scd22:'.*'scd2022:'/);
	harness.match(LOAD_LABEL_LIST[2], loadRefusalOf((pairing) => { pairing.sourcePredicate = 'owl:sameAs'; }), /scd2022Bridging: .*sourcePredicate 'owl:sameAs'.*edc:revisedAs/);
	harness.match(LOAD_LABEL_LIST[3], loadRefusalOf((pairing) => { pairing.citationTargetRuleList = []; }), /scd2022Bridging: .*citationTargetRuleList/);
	done();
});

// (g) label-prefix leakage (DECOROUS_INKWELL GO): the SCD judged facets select subjects by graph label ScdProperty and the declared
// facets read SCD's term roles through the source reader. Neither may take an Scd2022* node. Measured over the two forged graphs.
const LEAK_LABEL_LIST = Object.freeze(['g_leak no SCD judged facet selects a subject by an Scd2022 label (count)', 'g_leak the SCD declared walks over both forged graphs take no scd2022: subject (count)']);
sequence.push((done) => {
	harness.section('(g) label-prefix leakage: SCD facets take no Scd2022* node');
	if (forgedByToken.scd2022 === undefined) {
		LEAK_LABEL_LIST.forEach((oneLabel) => harness.ok(oneLabel, false, 'not checked: no scd2022 forge'));
		done();
		return;
	}
	const scdBridging = require(path.join(FORGES_DIR_PATH, 'scd', 'bridges', 'scdBridging'));
	const judgedLabelList = scdBridging.standardBridging.facetList.filter((oneFacet) => oneFacet.declarationTemplate.subjectSource !== undefined).map((oneFacet) => oneFacet.declarationTemplate.subjectSource.label);
	const labelLeakCount = forgedByToken.scd2022.nodes.filter((oneNode) => oneNode.labels.some((oneLabel) => judgedLabelList.indexOf(oneLabel) !== -1)).length;
	harness.equal(LEAK_LABEL_LIST[0], `${labelLeakCount} (labels ${judgedLabelList.join(',')})`, `0 (labels ${judgedLabelList.join(',')})`);
	const combinedNodeList = forgedByToken.scd.nodes.concat(forgedByToken.scd2022.nodes);
	const walkFacetNameList = Object.keys(scdBridging.bridgeHooksByFacetName).filter((facetName) => typeof scdBridging.bridgeHooksByFacetName[facetName].walkSourceAssertions === 'function');
	let walkLeakCount = 0;
	let walkFault = '';
	walkFacetNameList.forEach((facetName) => scdBridging.bridgeHooksByFacetName[facetName].walkSourceAssertions({ sourceChannelPathByKey: {}, sourceReader: sourceReaderOver(combinedNodeList), xLog: silentXLog }, (walkError, walkResult) => {
		walkFault = walkFault || String(walkError || '');
		walkLeakCount += walkError ? 0 : walkResult.assertionList.filter((oneAssertion) => /^scd2022:/.test(oneAssertion.subjectIdentity.stableId)).length;
	}));
	harness.equal(LEAK_LABEL_LIST[1], `${walkFault === '' ? walkLeakCount : walkFault}`, '0');
	// the twin: a 2022 node mislabelled with the draft's judged label IS counted, so the count above can see a leak
	const mislabelledNodeList = forgedByToken.scd2022.nodes.map((oneNode) => (oneNode.stableId === 'scd2022:Rubric/name' ? { ...oneNode, labels: oneNode.labels.concat(['ScdProperty']) } : oneNode));
	harness.equal('g_leakTwin observed RED: a 2022 node carrying ScdProperty is counted', mislabelledNodeList.filter((oneNode) => oneNode.labels.some((oneLabel) => judgedLabelList.indexOf(oneLabel) !== -1)).length, 1);
	done();
});

const runSequence = (index) => (index >= sequence.length ? harness.report() : sequence[index](() => runSequence(index + 1)));
runSequence(0);
