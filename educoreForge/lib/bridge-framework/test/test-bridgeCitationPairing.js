#!/usr/bin/env node
'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: CITATION pairings (odite DR, 2026-12-01) beside hub pairings, and every hub pairing unmoved
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     (a) STANDING: every hub pairing registered at the pinned main commit (acceptance/drExistingHubPairingRoster.json capturedAtCommit) is registered now with the SAME standardKey, targetHub and
         canonical-declaration sha256, no other hub pairing exists, and every hub bridging file is byte-identical
         (test/acceptance/drExistingHubPairingRoster.json). Re-pin only by a ruling, never to turn a red green.
     (b) the run refuses a citation unless the plugin AND the recipe say 'citation' AND matchBasis is 'declared', and refuses
         a hub pairing the recipe calls a citation; with the run's gate cut, each fault gets through (observed twin)
     (c) the contract and the composer: a citation composes with no hub half; malformed citation rows are refused by name
     (d) the recipe: citations[] expands with params.pairingKind 'citation'; an author's own pairingKind is refused
     (e) the use-case walk: the raw target is the author's identifier verbatim; an unmapped citation is refused with what to do;
         a rule resolves the exact node, and a target one character off is an orphan (no node), never a near match
     Pure: no Docker, no network, no judge.
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TREE_ROOT = path.join(__dirname, '..', '..', '..');
const FORGES_DIR_PATH = path.join(TREE_ROOT, 'forges');
const pluginRegistryLib = require('../pluginRegistry');
const bridgeComposerLib = require('../bridgeComposer');
const bridgePluginContractLib = require('../bridgePluginContract');
const standardBridgingContractLib = require('../standardBridgingContract');
const declaredTargetResolutionLib = require('../declaredTargetResolution');
const decisionBlockLib = require('../decisionBlock');
const toyBridgeScenario = require('./testSupport/toyBridgeScenario');
const recipeBridgeExpansionLib = require('../../../apps/graph-builder/lib/recipe-bridge-expansion');
const usecaseBridgingLib = require('../../../forges/usecase/bridges/usecaseBridging');
const rosterFixture = require('./acceptance/drExistingHubPairingRoster.json');

const sha256Hex = (text) => crypto.createHash('sha256').update(text).digest('hex');
const DR_CITATION_PAIRING_NAME_LIST = Object.freeze(['usecaseCaseCitationCaseDeclaredCorrespondence', 'usecaseCtdlasnCitationCtdlasnDeclaredCorrespondence', 'usecaseEdfiCitationEdfiDeclaredCorrespondence', 'usecaseScdCitationScdDeclaredCorrespondence']);
// ⟪odite P2, 2026-12-02; WORKORDER-P2-scdBridges-120226⟫ SCD's citation of CTDL-ASN (its ceasn terms; forges/scd/bridges/scdTermIriTargetForm.json)
const ODITE_P2_CITATION_PAIRING_NAME_LIST = Object.freeze(['scdCtdlasnCitationCtdlasnDeclaredCorrespondence']);
// ⟪odite P1b, 2026-12-03 (GENTEEL_GRAMOPHONE); WORKORDER-P1b-dctermsForge-120326⟫ SCD's citation of DCMI Metadata Terms (its dcterms
// terms; the same data file's dcterms row, composed with no code change)
const ODITE_P1B_CITATION_PAIRING_NAME_LIST = Object.freeze(['scdDctermsCitationDctermsDeclaredCorrespondence']);
// ⟪odite P1c, 2026-12-04 (INGENIOUS_SNUFFBOX); WORKORDER-P1c-scd2022Forge-120526⟫ the SCD 2022 edition's pairing with the working draft
// (each 2022 row edc:revisedAs the draft row of the same class and alias; the citation mechanism, rulings R4 to R6)
const ODITE_P1C_CITATION_PAIRING_NAME_LIST = Object.freeze(['scd2022ScdEditionScdDeclaredCorrespondence']);
const CITATION_PAIRING_NAME_LIST = Object.freeze(DR_CITATION_PAIRING_NAME_LIST.concat(ODITE_P2_CITATION_PAIRING_NAME_LIST, ODITE_P1B_CITATION_PAIRING_NAME_LIST, ODITE_P1C_CITATION_PAIRING_NAME_LIST).sort());

// ---------------------------------------------------------------------------------------------------------------------------
harness.section('(a) STANDING: every hub pairing and hub bridging file is byte-identical to the pinned roster');
// hubRosterDriftList — every way the registered hub pairings and hub bridging files differ from the fixture ([] when none)
const hubRosterDriftList = ({ hubPairingRowList, hubBridgingDigestByToken, fixture }) => {
	const driftList = [];
	const nowByName = hubPairingRowList.reduce((soFar, oneRow) => Object.assign(soFar, { [oneRow.bridgeName]: oneRow }), {});
	const wasByName = fixture.hubPairingRowList.reduce((soFar, oneRow) => Object.assign(soFar, { [oneRow.bridgeName]: oneRow }), {});
	Object.keys(wasByName).sort().forEach((bridgeName) => {
		const was = wasByName[bridgeName];
		const now = nowByName[bridgeName];
		if (now === undefined) {
			driftList.push(`${bridgeName}: no longer registered`);
			return;
		}
		['standardKey', 'targetHub', 'declarationDigest'].forEach((memberName) => {
			if (now[memberName] !== was[memberName]) {
				driftList.push(`${bridgeName}.${memberName}: ${was[memberName]} -> ${now[memberName]}`);
			}
		});
	});
	Object.keys(nowByName).filter((bridgeName) => wasByName[bridgeName] === undefined).sort().forEach((bridgeName) => driftList.push(`${bridgeName}: a hub pairing not in the roster`));
	Object.keys(fixture.hubBridgingDigestByToken).concat(Object.keys(hubBridgingDigestByToken)).filter((hubToken, index, list) => list.indexOf(hubToken) === index).sort().forEach((hubToken) => {
		if (hubBridgingDigestByToken[hubToken] !== fixture.hubBridgingDigestByToken[hubToken]) {
			driftList.push(`hub bridging '${hubToken}': ${fixture.hubBridgingDigestByToken[hubToken]} -> ${hubBridgingDigestByToken[hubToken]}`);
		}
	});
	return driftList;
};
const registry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: FORGES_DIR_PATH });
const entryList = Object.keys(registry.entryByBridgeName).sort().map((bridgeName) => registry.entryByBridgeName[bridgeName]);
const hubPairingRowList = entryList.filter((oneEntry) => oneEntry.bridgeDeclaration.pairingKind === undefined).map((oneEntry) => ({ bridgeName: oneEntry.bridgeName, standardKey: oneEntry.standardKey, targetHub: oneEntry.targetHub, declarationDigest: sha256Hex(oneEntry.declarationCanonicalText) }));
const hubBridgingDigestByToken = {};
fs.readdirSync(FORGES_DIR_PATH).sort().forEach((bundleName) => {
	const descriptorPath = path.join(FORGES_DIR_PATH, bundleName, 'parserDescriptor.ini');
	const moduleMatch = fs.existsSync(descriptorPath) ? fs.readFileSync(descriptorPath, 'utf8').match(/^hubBridgingModule=(.+)$/m) : null;
	if (moduleMatch !== null) {
		hubBridgingDigestByToken[bundleName] = sha256Hex(fs.readFileSync(path.join(FORGES_DIR_PATH, bundleName, moduleMatch[1].trim())));
	}
});
const baseDriftCount = hubRosterDriftList({ hubPairingRowList, hubBridgingDigestByToken, fixture: rosterFixture }).length;
harness.equal(`the ${rosterFixture.hubPairingRowList.length} hub pairings and ${Object.keys(rosterFixture.hubBridgingDigestByToken).length} hub bridging files of ${rosterFixture.capturedAtCommit} are unmoved`, hubRosterDriftList({ hubPairingRowList, hubBridgingDigestByToken, fixture: rosterFixture }).join('\n'), '');
// the comparator is seen to catch each kind of drift (a digest moved, a pairing dropped, a hub pairing added, a hub file edited)
const movedRowList = hubPairingRowList.map((oneRow, rowIndex) => (rowIndex === 0 ? { ...oneRow, declarationDigest: sha256Hex('moved') } : oneRow));
harness.ok('twin: a moved declaration digest is caught', hubRosterDriftList({ hubPairingRowList: movedRowList, hubBridgingDigestByToken, fixture: rosterFixture }).length === baseDriftCount + 1);
harness.ok('twin: a dropped hub pairing is caught', hubRosterDriftList({ hubPairingRowList: hubPairingRowList.slice(1), hubBridgingDigestByToken, fixture: rosterFixture }).length === baseDriftCount + 1);
harness.ok('twin: an added hub pairing is caught', hubRosterDriftList({ hubPairingRowList: hubPairingRowList.concat([{ bridgeName: 'injectedHubPlugin', standardKey: 'x', targetHub: 'ceds', declarationDigest: 'x' }]), hubBridgingDigestByToken, fixture: rosterFixture }).length === baseDriftCount + 1);
harness.ok('twin: an edited hub bridging file is caught', hubRosterDriftList({ hubPairingRowList, hubBridgingDigestByToken: { ...hubBridgingDigestByToken, ctdl: sha256Hex('edited') }, fixture: rosterFixture }).length >= 1);
harness.equal('the citation pairings are exactly the DR four, odite P2\'s one, odite P1b\'s one and odite P1c\'s one, each declared, no judge words, no hub half', entryList.filter((oneEntry) => oneEntry.bridgeDeclaration.pairingKind !== undefined).map((oneEntry) => `${oneEntry.bridgeName}:${oneEntry.bridgeDeclaration.pairingKind}:${oneEntry.bridgeDeclaration.matchBasis}:${JSON.stringify(oneEntry.judgeWording)}:${hubBridgingDigestByToken[oneEntry.targetHub] === undefined}`).join(','), CITATION_PAIRING_NAME_LIST.map((bridgeName) => `${bridgeName}:citation:declared:null:true`).join(','));

// ---------------------------------------------------------------------------------------------------------------------------
harness.section('(b) the run: a citation reaches only the declared path; a hub pairing cannot pose as one');
const PAIRING_GATE_FIND = 'const pairingKindFault = bridgePluginContractLib.pairingKindRunRefusal({ bridgeDeclaration, runConfig: spec.config });';
const PAIRING_GATE_CUT = "const pairingKindFault = '';";
const toyBridgeName = toyBridgeScenario.makeScenario().spec.bridge;
const runFault = ({ faultName, mutate, refusalRe, gateCut }, done) => {
	const scenario = toyBridgeScenario.makeScenario();
	mutate(scenario);
	if (gateCut === true) {
		scenario.frameworkMutationList.push({ modulePath: path.join(toyBridgeScenario.FRAMEWORK_DIR, 'bridge-framework.js'), find: PAIRING_GATE_FIND, replace: PAIRING_GATE_CUT });
	}
	toyBridgeScenario.runScenario(scenario, (unusedError, result) => {
		const refusalText = String(result.runError || result.thrownFromRun || '');
		if (gateCut === true) {
			harness.ok(`${faultName}: with the run's pairing gate cut, the fault gets through that gate (observed twin)`, !refusalRe.test(refusalText), refusalText.slice(0, 240));
		} else {
			harness.match(`${faultName}: refused by name`, refusalText, refusalRe);
		}
		done();
	});
};
const asCitationPlugin = (scenario, matchBasisOverride) => {
	const toyEntry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: toyBridgeScenario.FIXTURE_FORGES_DIR }).entryByBridgeName[toyBridgeName];
	scenario.pluginModuleOverrides[toyBridgeName] = {
		bridgeDeclaration: { ...toyEntry.bridgeDeclaration, pairingKind: 'citation', ...(matchBasisOverride === undefined ? {} : { matchBasis: matchBasisOverride }) },
		bridgeTarget: { targetHub: toyEntry.targetHub, judgeWording: null, pairingKind: 'citation' },
	};
};
const FAULT_LIST = [
	{ faultName: 'a hub pairing the recipe runs as a citation', mutate: (scenario) => { scenario.spec.config.pairingKind = 'citation'; }, refusalRe: /is a hub pairing but the recipe runs it as a citation pairing/ },
	{ faultName: 'a citation whose matchBasis is not declared', mutate: (scenario) => { asCitationPlugin(scenario); scenario.spec.config.pairingKind = 'citation'; }, refusalRe: /is a citation pairing with matchBasis '[a-zA-Z]+'; a citation is matchBasis 'declared' only/ },
	{ faultName: 'a citation the recipe runs as a hub pairing', mutate: (scenario) => { asCitationPlugin(scenario); }, refusalRe: /is a citation pairing but the recipe runs it as a hub pairing/ },
];
const sequence = [];
FAULT_LIST.forEach((oneFault) => {
	sequence.push((done) => runFault(oneFault, done));
	sequence.push((done) => runFault({ ...oneFault, gateCut: true }, done));
});
harness.equal('pairingKindRunRefusal admits an agreeing declared citation', bridgePluginContractLib.pairingKindRunRefusal({ bridgeDeclaration: { bridgeName: 'x', pairingKind: 'citation', matchBasis: 'declared' }, runConfig: { pairingKind: 'citation' } }), '');
harness.equal('pairingKindRunRefusal admits a hub pairing the recipe leaves unmarked', bridgePluginContractLib.pairingKindRunRefusal({ bridgeDeclaration: { bridgeName: 'x', matchBasis: 'derived' }, runConfig: {} }), '');

const afterRun = () => {
	// -----------------------------------------------------------------------------------------------------------------------
	harness.section('(c) the contract and the composer');
	const usecaseBridging = usecaseBridgingLib.standardBridging;
	const composeWith = (standardBridging) => bridgeComposerLib.composePluginModuleList({ standardBridging, bridgeHooksByFacetName: usecaseBridgingLib.bridgeHooksByFacetName, hubBridgingByToken: { ceds: require('../../../forges/ceds/lib/cedsHubBridging').hubBridging, ctdl: require('../../../forges/ctdl/lib/ctdlHubBridging').hubBridging }, bundleDirName: 'usecase' });
	const composed = composeWith(usecaseBridging);
	const citationModuleList = (composed.pluginModuleList || []).filter((oneModule) => oneModule.bridgeDeclaration.pairingKind === 'citation');
	harness.equal('the use case composes four citations, in facet order', citationModuleList.map((oneModule) => `${oneModule.bridgeDeclaration.bridgeName}->${oneModule.bridgeTarget.targetHub}`).join(','), 'usecaseCaseCitationCaseDeclaredCorrespondence->case,usecaseCtdlasnCitationCtdlasnDeclaredCorrespondence->ctdlasn,usecaseEdfiCitationEdfiDeclaredCorrespondence->edfi,usecaseScdCitationScdDeclaredCorrespondence->scd');
	harness.ok('each citation takes its OWN rules and blinding, no hub key, judgeWording null', citationModuleList.length === 4 && citationModuleList.every((oneModule) => JSON.stringify(oneModule.bridgeDeclaration.declaredTargetRuleList) === JSON.stringify([{ ruleKind: 'stableIdTemplate', pattern: '^(.+)$', stableIdTemplate: '{1}' }]) && JSON.stringify(oneModule.bridgeDeclaration.blindingDeclaration) === '["citedIdentifier"]' && oneModule.bridgeDeclaration.remodelTableRef === null && oneModule.bridgeDeclaration.candidateRetrieval === undefined && oneModule.bridgeDeclaration.promptIdentifierScan === undefined && oneModule.bridgeTarget.judgeWording === null));
	const withFacet = (facetEdit) => ({ ...usecaseBridging, facetList: usecaseBridging.facetList.map((oneFacet) => (oneFacet.facetName === 'ScdCitation' ? facetEdit(oneFacet) : oneFacet)) });
	const refusalOf = (standardBridging) => String((composeWith(standardBridging).error || {}).message);
	harness.match('a citation facet whose matchBasis is not declared is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, declarationTemplate: { ...oneFacet.declarationTemplate, matchBasis: 'derived' } }))), /declares citations with matchBasis "derived"/);
	harness.match('a token that is both a hub pair and a citation is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByHubToken: { scd: usecaseBridging.facetList[0].pairByHubToken.ceds } }))), /names 'scd' as both a hub pair and a citation/);
	harness.match('a citation row blinding by hub anchor is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByCitationToken: { scd: { ...oneFacet.pairByCitationToken.scd, blindingOrder: [{ hubAnchor: 0 }] } } }))), /blindingOrder must be a list of plain field names/);
	harness.match('a citation row with an unanchored rule is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByCitationToken: { scd: { ...oneFacet.pairByCitationToken.scd, declaredTargetRuleList: [{ ruleKind: 'stableIdTemplate', pattern: '(.+)', stableIdTemplate: '{1}' }] } } }))), /pattern must be a non-empty regular expression anchored/);
	harness.match('a citation row with an unknown key is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByCitationToken: { scd: { ...oneFacet.pairByCitationToken.scd, candidateRetrieval: null } } }))), /carries unknown key 'candidateRetrieval'/);
	harness.match('an empty pairByCitationToken is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByCitationToken: {} }))), /pairByCitationToken is not a non-empty object/);
	harness.match('a registered citation whose bridgeTarget carries judge words is refused', String((bridgePluginContractLib.validateBridgeTarget({ bridgeTarget: { targetHub: 'scd', judgeWording: { toolCandidateNoun: 'SCD candidate' }, pairingKind: 'citation' } }) || {}).message), /a citation pairing states judgeWording null/);
	harness.equal('standardBridgingContract lists the optional facet key', standardBridgingContractLib.FACET_OPTIONAL_KEY_LIST.join(','), 'pairByCitationToken');

	// -----------------------------------------------------------------------------------------------------------------------
	harness.section('(d) the recipe: citations[] expands to a citation pairing');
	const standardBridgingFor = (sourceToken) => pluginRegistryLib.standardBridgingFor({ forgesDirPath: FORGES_DIR_PATH, standardKey: sourceToken });
	const expanded = recipeBridgeExpansionLib.expandRecipeBridges({ recipe: { bridges: [{ source: 'usecase', citations: ['scd'], dependencies: ['usecase', 'scd', 'ceds'], facet: 'ScdCitation' }] }, standardBridgingFor });
	harness.equal('the expanded entry names the target in its plumbing slot, with params.pairingKind', JSON.stringify(expanded.recipe && expanded.recipe.bridges), JSON.stringify([{ source: 'usecase', hub: 'scd', bridge: 'usecaseScdCitationScdDeclaredCorrespondence', dependencies: ['usecase', 'scd', 'ceds'], params: { pairingKind: 'citation' } }]));
	const expansionRefusalOf = (bridgeEntry) => String((recipeBridgeExpansionLib.expandRecipeBridges({ recipe: { bridges: [bridgeEntry] }, standardBridgingFor }).error || {}).message);
	harness.match('an author stating pairingKind in params is refused', expansionRefusalOf({ source: 'usecase', hubs: ['ceds'], dependencies: ['usecase', 'ceds'], facet: '', params: { pairingKind: 'citation' } }), /params states pairingKind "citation"/);
	harness.match('an entry naming both hubs and citations is refused', expansionRefusalOf({ source: 'usecase', citations: ['scd'], hubs: ['ceds'], dependencies: ['usecase', 'scd'], facet: 'ScdCitation' }), /names citations\[\] and also \[hubs\]/);
	harness.match('a citation the facet does not declare is refused', expansionRefusalOf({ source: 'usecase', citations: ['case'], dependencies: ['usecase', 'case'], facet: 'ScdCitation' }), /does not citation \[case\]; it declares \[scd\]/);
	harness.match('a hub facet cannot be named in citations[]', expansionRefusalOf({ source: 'usecase', citations: ['ceds'], dependencies: ['usecase', 'ceds'], facet: '' }), /does not citation \[ceds\]; it declares \[\]/);

	// -----------------------------------------------------------------------------------------------------------------------
	harness.section('(e) the use-case walk and the exact-node rule');
	const citationNode = (citedStandard, citedIdentifier, stableId) => ({ stableId, properties: { citedStandard, citedIdentifier, referenceKind: 'element', resolutionAnchor: 'graph', linkageStatus: 'linked' } });
	const walkOf = (facetName, nodeList, done) => usecaseBridgingLib.bridgeHooksByFacetName[facetName].walkSourceAssertions({ sourceChannelPathByKey: {}, sourceReader: { readSourceNodes: (unusedArgs, cb) => cb('', nodeList) }, xLog: { status: () => {} } }, done);
	const nodeList = [citationNode('EdFi', 'edfi:domainEntity/LearningStandard', 'usecase:ref/EdFi/edfi:domainEntity%2FLearningStandard'), citationNode('CEDS', 'C200079', 'usecase:ref/CEDS/C200079')];
	walkOf('EdfiCitation', nodeList, (walkError, walked) => {
		harness.equal('the EdFi citation facet walks only its citation, raw target = the identifier VERBATIM (not the percent-encoded local part)', walkError ? walkError : walked.assertionList.map((oneAssertion) => `${oneAssertion.subjectIdentity.stableId}=>${oneAssertion.rawTargetList[0].rawValue}`).join(','), 'usecase:ref/EdFi/edfi:domainEntity%2FLearningStandard=>edfi:domainEntity/LearningStandard');
		walkOf('', nodeList.concat([citationNode('Gadget', 'gadget:Thing', 'usecase:ref/Gadget/gadget:Thing')]), (unmappedError) => {
			harness.match('a graph-anchored linked citation of an unmapped standard is REFUSED, naming it and what to do', String(unmappedError), /usecase:ref\/Gadget\/gadget:Thing \(Gadget\).*add a citation facet for each such standard: name it in citationTargetTokenByCitedStandard/);
			const targetIndex = declaredTargetResolutionLib.targetIndexFor({ targetRecordList: [{ stableId: 'edfi:domainEntity/LearningStandard', properties: {} }, { stableId: 'edfi:domainEntity/LearningStandardX', properties: {} }], targetEdgeList: [] });
			const ruleList = citationModuleList.length ? citationModuleList[0].bridgeDeclaration.declaredTargetRuleList : [];
			harness.equal('the rule lands on the exact node', JSON.stringify(declaredTargetResolutionLib.resolveDeclaredTarget({ ruleList, rawTarget: 'edfi:domainEntity/LearningStandard', targetIndex }).stableIdList), '["edfi:domainEntity/LearningStandard"]');
			harness.equal('a target one character off names NO node (an orphan), never the near match', JSON.stringify(declaredTargetResolutionLib.resolveDeclaredTarget({ ruleList, rawTarget: 'edfi:domainEntity/LearningStandarx', targetIndex }).stableIdList), '[]');
			runCitationEndToEnd(() => harness.report());
		});
	});
};
// ---------------------------------------------------------------------------------------------------------------------------
// (f) END TO END through the run (gate 4 of 2026-12-01 found the run reading judgeWording.toolCandidateNoun for every plugin, so a
// citation, whose judgeWording is null, threw a TypeError before its first read). A real declared plugin (the shipped CTDL->CEDS
// declared correspondence, over the same CTDL forge and CEDS target fixture its own suite uses) is run AS A CITATION: its declaration and
// bridgeTarget say pairingKind 'citation', judgeWording null, and the recipe says the same. It must run to the end, judging nothing, and
// write exactly the edges it writes as a hub pairing.
const FRAMEWORK_TEST_DIR = __dirname;
const CEDS_TARGET_FIXTURE = JSON.parse(fs.readFileSync(path.join(FRAMEWORK_TEST_DIR, 'fixtures', 'declaredBridge', 'cedsSeamTargets.json'), 'utf8'));
const doubleNodeOf = (oneNode) => ({ stableId: oneNode.stableId, labels: oneNode.labels.slice(), properties: { ...oneNode.properties, stableId: oneNode.stableId } });
const doubleEdgeOf = (oneEdge) => ({ fromStableId: oneEdge.fromRef.id, toStableId: oneEdge.toRef.id, type: oneEdge.type, properties: { ...(oneEdge.properties || {}) } });
const declaredRunOf = ({ graph, asCitation }, callback) => {
	const scenario = toyBridgeScenario.makeScenario();
	scenario.forgesDirOverride = FORGES_DIR_PATH;
	scenario.graph = graph;
	scenario.hangGuardMs = 120000;
	if (asCitation === true) {
		const hubEntry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: FORGES_DIR_PATH }).entryByBridgeName.ctdlCedsDeclaredCorrespondence;
		scenario.pluginModuleOverrides = { ctdlCedsDeclaredCorrespondence: { bridgeDeclaration: { ...hubEntry.bridgeDeclaration, pairingKind: 'citation' }, bridgeTarget: { targetHub: 'ceds', judgeWording: null, pairingKind: 'citation' } } };
	}
	scenario.spec = {
		inGraph: { graphName: 'DEV_citationEndToEndDouble' },
		bridge: 'ctdlCedsDeclaredCorrespondence',
		source: 'ctdl',
		hub: 'ceds',
		applyLabel: 'BridgedRelation',
		rebridge: true,
		config: { limit: undefined, offset: undefined, sourceStandard: 'ctdl', sourceStandardName: 'CTDL', sourceVersion: 'Release 20260327', hubVersion: '14.0.0.0', hubStandardName: 'CEDS', pairWith: undefined, pairWithVersion: undefined, familyStandards: ['ctdl'], ...(asCitation === true ? { pairingKind: 'citation' } : {}) },
	};
	toyBridgeScenario.runScenario(scenario, (unusedError, result) => callback(result));
};
const edgeTextOf = (result) => (result.graphDouble ? result.graphDouble.state.writtenEdgeList.map((oneEdge) => `${oneEdge.fromStableId}>${oneEdge.toStableId}>${oneEdge.properties.sourcePredicate}`).sort().join('|') : '');
const runCitationEndToEnd = (done) => {
	harness.section('(f) end to end: a declared plugin runs as a CITATION through the whole run');
	const bundle = require(path.join(FORGES_DIR_PATH, 'ctdl', 'forgeCtdl'))({ embedder: null });
	bundle.forge({ sourcePath: path.join(FORGES_DIR_PATH, 'ctdl', 'assets', 'standardSourceData', '01', 'ctdl-schema.json'), owner: moduleName, skipEmbedding: true }, (forgeError, ctdlForged) => {
		if (forgeError) {
			harness.ok('the CTDL forge for the end-to-end run', false, forgeError);
			done();
			return;
		}
		const graph = {
			nodeList: ctdlForged.nodes.map(doubleNodeOf).concat(CEDS_TARGET_FIXTURE.nodeList.map((oneNode) => ({ stableId: oneNode.stableId, labels: oneNode.labels.slice(), properties: { ...oneNode.properties } }))),
			edgeList: ctdlForged.edges.map(doubleEdgeOf).concat(CEDS_TARGET_FIXTURE.edgeList.map((oneEdge) => ({ ...oneEdge, properties: {} }))),
		};
		declaredRunOf({ graph, asCitation: false }, (hubResult) => {
			declaredRunOf({ graph, asCitation: true }, (citationResult) => {
				const citationFault = String(citationResult.runError || citationResult.constructionError || citationResult.thrownFromRun || '');
				harness.equal('the citation run completes (no refusal, no throw)', citationFault, '');
				harness.ok('the citation run judged nothing', citationResult.stores !== undefined && citationResult.stores.judgmentCache.getCallCount === 0, citationResult.stores ? `judgment cache get() ${citationResult.stores.judgmentCache.getCallCount}` : 'no stores');
				harness.ok('the citation run writes exactly the hub run\'s edges (and some)', edgeTextOf(hubResult) !== '' && edgeTextOf(citationResult) === edgeTextOf(hubResult), `hub ${edgeTextOf(hubResult).split('|').length} edge(s), citation ${edgeTextOf(citationResult) === '' ? 0 : edgeTextOf(citationResult).split('|').length}`);
				// WORLDLY_CARAFE (code estimation, derivedIndexes.js:205 stamps objectStandardName from header.hubName): a citation block's header
				// must name the CITED standard there (the target's standardName, here the CEDS fixture's), never a hub it does not have
				const lastRow = citationResult.stores ? citationResult.stores.decisionStore.rowList[citationResult.stores.decisionStore.rowList.length - 1] : undefined;
				const citationHeader = lastRow === undefined ? null : decisionBlockLib.parseFrozenText(lastRow.frozenText).block.header;
				harness.equal('the citation block\'s header.hubName is the cited standard', citationHeader === null ? null : citationHeader.hubName, 'CEDS');
				runSssomAbsence({ ctdlForged }, done);
			});
		});
	});
};

// (g) NO SSSOM FOR A CITATION, DECLARED (gate 5 of 2026-12-01: the SSSOM exporter refused the first citation, "objectStableId
// case:CFItemDType has no card with uri and name", because a citation's target is a non-hub BASE node, not a hub card; TQ Q23: a citation
// claims no shared meaning, and SSSOM is a mapping format). The targets here are the CEDS fixture with every 'uri' removed, as a non-hub
// standard's base nodes are. A citation run must complete, write NO .sssom.tsv, and write the declared absence <blockHash>.noSssom.json
// beside where it would be. A HUB run over the same targets must still be REFUSED by the exporter's MUST (the absence is for citations only).
const forensicsFileListOf = (result) => {
	const baseDirPath = result.stores && result.stores.matchForensics ? result.stores.matchForensics.baseDirPath : null;
	if (baseDirPath === null || !fs.existsSync(baseDirPath)) {
		return [];
	}
	return fs.readdirSync(baseDirPath).reduce((soFar, pairDirName) => soFar.concat(fs.statSync(path.join(baseDirPath, pairDirName)).isDirectory() ? fs.readdirSync(path.join(baseDirPath, pairDirName)).map((fileName) => path.join(baseDirPath, pairDirName, fileName)) : []), []);
};
const runSssomAbsence = ({ ctdlForged }, done) => {
	harness.section('(g) a citation writes no SSSOM, and says so; a hub pairing still must');
	const uriLessTargetNodeList = CEDS_TARGET_FIXTURE.nodeList.map((oneNode) => {
		const properties = { ...oneNode.properties };
		delete properties.uri;
		return { stableId: oneNode.stableId, labels: oneNode.labels.slice(), properties };
	});
	const graph = {
		nodeList: ctdlForged.nodes.map(doubleNodeOf).concat(uriLessTargetNodeList),
		edgeList: ctdlForged.edges.map(doubleEdgeOf).concat(CEDS_TARGET_FIXTURE.edgeList.map((oneEdge) => ({ ...oneEdge, properties: {} }))),
	};
	declaredRunOf({ graph, asCitation: true }, (citationResult) => {
		const citationFault = String(citationResult.runError || citationResult.constructionError || citationResult.thrownFromRun || '');
		harness.equal('a citation over uri-less base nodes completes (no SSSOM refusal)', citationFault, '');
		const fileList = forensicsFileListOf(citationResult);
		harness.equal('it writes NO .sssom.tsv', fileList.filter((oneFile) => /\.sssom\.tsv$/.test(oneFile)).length, 0);
		const absenceFileList = fileList.filter((oneFile) => /\.noSssom\.json$/.test(oneFile));
		const absence = absenceFileList.length === 1 ? JSON.parse(fs.readFileSync(absenceFileList[0], 'utf8')) : null;
		harness.ok('it writes ONE declared absence naming the block, the pairing kind and the reason', absence !== null && absence.pairingKind === 'citation' && /no mapping claim/.test(absence.reason) && path.basename(absenceFileList[0]) === `${absence.decisionBlockHash}.noSssom.json`, JSON.stringify(absence));
		declaredRunOf({ graph, asCitation: false }, (hubResult) => {
			harness.match('a HUB run over the same uri-less targets is still refused by the exporter (the MUST stands for hub pairings)', String(hubResult.runError || hubResult.thrownFromRun || ''), /has no card with uri and name/);
			done();
		});
	});
};

const runSequence = (index) => (index >= sequence.length ? afterRun() : sequence[index](() => runSequence(index + 1)));
runSequence(0);
