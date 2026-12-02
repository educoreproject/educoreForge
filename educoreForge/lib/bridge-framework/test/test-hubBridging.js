#!/usr/bin/env node
'use strict';

// test-hubBridging.js — R2 of the hub-neutral bridge lane (2026-10-21): each hub declares the HUB HALF of every bridge toward it
// once, in a file of its own (forges/<hub>/lib/<hub>HubBridging.js, located by the hub descriptor's hubBridgingModule key), and
// the contract (lib/bridge-framework/hubBridgingContract.js) refuses anything it does not name. Nothing reads it yet; R3 does.
//
// PROVES:
//   (a) the contract: both shipped declarations validate; an unknown key, every missing required key and a wrong kind are each
//       refused BY NAME (the key is named in the refusal)
//   (b) the loader finds the file by the hub bundle's DECLARED location (parserDescriptor hubBridgingModule), never by a
//       hub-name switch: it loads both shipped hubs, refuses a hub whose descriptor declares no bridging module, refuses an
//       unknown hub token, and refuses a file whose hubToken is not its bundle's
//   (c) the CEDS values are COPIED, not invented: each equals what today's CEDS-targeting plugins carry (read from the
//       plugins in this test); the ruled exception (pesc260805's two plugins keep a 5-field candidate list as a pair
//       override, SCARLET_ARROW 2026-10-21) is asserted to still DIFFER, so the exception cannot go stale silently
//   (d) ONE hub id list: the CEDS hub's identifier list is byte-equal (sha256) to every one of the ten per-plugin copies
//   (e) the hub module never requires the bridging file (plan T4: the forged hub output cannot move)
//   (f) the CTDL values equal what today's CTDL-targeting plugin carries
//   (c, f) ⟪zeroBacklog lane C3⟫ each declared plugin's rules are its hub's list filtered by its OWN pair value; counts frozen
//   (g) the framework files name no hub

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: hub bridging declarations, their contract and loader (R2)
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const TREE_ROOT = path.join(__dirname, '..', '..', '..');
const FORGES_DIR_PATH = path.join(TREE_ROOT, 'forges');
const contractLib = require('../hubBridgingContract');
const loaderLib = require('../hubBridgingLoader');
const pluginRegistryLib = require('../pluginRegistry');
const { canonicalJsonText } = require('../bridgePluginContract');
const standardBridgingContractLib = require('../standardBridgingContract');
const { derivedBridgeNameFor } = require('../bridgeComposer');

const sameText = (leftValue, rightValue) => canonicalJsonText(leftValue) === canonicalJsonText(rightValue);
const sha256OfFile = (filePath) => crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');

// ⟪zeroBacklog lane C3, 2026-10-23, ruled BRONZE_CROWN⟫ a declared plugin's rules are the hub's list FILTERED BY ITS OWN PAIR
// VALUE (the composed pair row's declaredTargetRuleList, standardBridgingContract DECLARED_TARGET_RULE_KIND_FILTER_BY_PAIR_VALUE):
// 'fromHub' takes the list whole, 'fromHubStableIdTemplateRules' its stableIdTemplate rules. A plugin whose pair value cannot be
// read (not composed, or no facet derives its name) gets no expected list, so it reads as a mismatch, never as a pass.
const pairRuleValueOf = (oneEntry) => {
	const standardBridging = require(oneEntry.pluginFilePath).standardBridging;
	if (standardBridging === undefined) {
		return undefined;
	}
	const facet = standardBridging.facetList.find((oneFacet) => derivedBridgeNameFor({ bridgeNameStem: standardBridging.bridgeNameStem, facetName: oneFacet.facetName, hubToken: oneEntry.targetHub, matchBasis: oneEntry.bridgeDeclaration.matchBasis }) === oneEntry.bridgeName);
	return facet === undefined || facet.pairByHubToken[oneEntry.targetHub] === undefined ? undefined : facet.pairByHubToken[oneEntry.targetHub].declaredTargetRuleList;
};
const declaredRuleMismatchList = (declaredEntryList, hubRuleList) => declaredEntryList.filter((oneEntry) => {
	const pairValue = pairRuleValueOf(oneEntry);
	const ruleKindFilter = standardBridgingContractLib.DECLARED_TARGET_RULE_KIND_FILTER_BY_PAIR_VALUE[pairValue];
	if (ruleKindFilter === undefined) {
		return true;
	}
	const expectedRuleList = ruleKindFilter === null ? hubRuleList : hubRuleList.filter((oneRule) => ruleKindFilter.indexOf(oneRule.ruleKind) !== -1);
	return !sameText(oneEntry.bridgeDeclaration.declaredTargetRuleList, expectedRuleList);
}).map((oneEntry) => `${oneEntry.bridgeName}(${pairRuleValueOf(oneEntry)})`);
// frozen: the declared plugins toward each hub (ctdl→ceds and pescld→ceds; ctdlasn→ctdl and pescld→ctdl)
// ⟪nextStandards-102326 wave 2 lane G, 2026-10-24 (RUBY_PORTAL)⟫ ADDED, in this lane's own table: SEDM's declared identity toward CEDS
const NEXT_STANDARDS_WAVE2_LANE_G_DECLARED_CEDS_PLUGIN_NAME_LIST = Object.freeze(['sedmCedsDeclaredIdentity']);
// ⟪useCaseForge-102926 Phase 2a, 2026-10-29 (RADIANT_HAVEN)⟫ ADDED: the use-case standard's declared citation plugins, one toward each hub
const USE_CASE_FORGE_DECLARED_PLUGIN_NAME_LIST_BY_HUB_TOKEN = Object.freeze({ ceds: Object.freeze(['usecaseCedsDeclaredCorrespondence']), ctdl: Object.freeze(['usecaseCtdlCitationCtdlDeclaredCorrespondence']) });
// ⟪odite P2, 2026-12-02 (SPRIGHTLY_OPERA); WORKORDER-P2-scdBridges-120226⟫ ADDED: SCD's declared reuse pairs (owl:sameAs), one toward each hub
const ODITE_P2_DECLARED_PLUGIN_NAME_LIST_BY_HUB_TOKEN = Object.freeze({ ceds: Object.freeze(['scdCedsReuseCedsDeclaredCorrespondence']), ctdl: Object.freeze(['scdCtdlReuseCtdlDeclaredCorrespondence']) });
const DECLARED_PLUGIN_COUNT_BY_HUB_TOKEN = Object.freeze({ ceds: 2 + NEXT_STANDARDS_WAVE2_LANE_G_DECLARED_CEDS_PLUGIN_NAME_LIST.length + USE_CASE_FORGE_DECLARED_PLUGIN_NAME_LIST_BY_HUB_TOKEN.ceds.length + ODITE_P2_DECLARED_PLUGIN_NAME_LIST_BY_HUB_TOKEN.ceds.length, ctdl: 2 + USE_CASE_FORGE_DECLARED_PLUGIN_NAME_LIST_BY_HUB_TOKEN.ctdl.length + ODITE_P2_DECLARED_PLUGIN_NAME_LIST_BY_HUB_TOKEN.ctdl.length });

harness.section('(b) the loader, by declared location');
const cedsLoaded = loaderLib.loadHubBridging({ forgesDirPath: FORGES_DIR_PATH, hubToken: 'ceds' });
const ctdlLoaded = loaderLib.loadHubBridging({ forgesDirPath: FORGES_DIR_PATH, hubToken: 'ctdl' });
harness.ok('the CEDS hub bridging declaration loads', cedsLoaded.error === undefined, cedsLoaded.error && cedsLoaded.error.message);
harness.ok('the CTDL hub bridging declaration loads', ctdlLoaded.error === undefined, ctdlLoaded.error && ctdlLoaded.error.message);
if (cedsLoaded.error || ctdlLoaded.error) {
	harness.report();
	return;
}
const cedsHubBridging = cedsLoaded.hubBridging;
const ctdlHubBridging = ctdlLoaded.hubBridging;
harness.match('a hub whose descriptor declares no bridging module is refused by name', String((loaderLib.loadHubBridging({ forgesDirPath: FORGES_DIR_PATH, hubToken: 'edfi' }).error || {}).message), /declares no hubBridgingModule/);
harness.match('an unknown hub token is refused by name', String((loaderLib.loadHubBridging({ forgesDirPath: FORGES_DIR_PATH, hubToken: 'nosuchhub' }).error || {}).message), /no forge bundle 'nosuchhub'/);
// a scratch forges tree whose bridging file names the wrong hubToken
const scratchForgesDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'testHubBridging-'));
fs.mkdirSync(path.join(scratchForgesDirPath, 'toyhub', 'lib'), { recursive: true });
fs.writeFileSync(path.join(scratchForgesDirPath, 'toyhub', 'parserDescriptor.ini'), '[parserDescriptor]\nstandardName=TOYHUB\nentryModule=forgeToyhub.js\nhubModule=hubToyhub.js\nhubNamespace=https://example.org/toyhub/\nhubBridgingModule=lib/toyhubHubBridging.js\n');
fs.writeFileSync(path.join(scratchForgesDirPath, 'toyhub', 'lib', 'toyhubHubBridging.js'), `module.exports = ${JSON.stringify({ hubBridging: { ...ctdlHubBridging, hubToken: 'otherhub' } })};\n`);
harness.match('a bridging file whose hubToken is not its bundle\'s is refused by name', String((loaderLib.loadHubBridging({ forgesDirPath: scratchForgesDirPath, hubToken: 'toyhub' }).error || {}).message), /declares hubToken 'otherhub' but sits in bundle 'toyhub'/);
fs.rmSync(scratchForgesDirPath, { recursive: true, force: true });

harness.section('(a) the contract');
harness.ok('the CEDS declaration validates', contractLib.validateHubBridging({ hubBridging: cedsHubBridging }) === null);
harness.ok('the CTDL declaration validates', contractLib.validateHubBridging({ hubBridging: ctdlHubBridging }) === null);
const refusalTextOf = (hubBridging) => String((contractLib.validateHubBridging({ hubBridging }) || {}).message);
harness.match('an unknown key is refused by name', refusalTextOf({ ...cedsHubBridging, hubColour: 'blue' }), /unknown key 'hubColour'/);
contractLib.HUB_BRIDGING_KEY_LIST.forEach((keyName) => {
	const withoutKey = { ...cedsHubBridging };
	delete withoutKey[keyName];
	harness.match(`a missing '${keyName}' is refused by name`, refusalTextOf(withoutKey), new RegExp(`missing required key '${keyName}'`));
});
harness.match('a wrong kind is refused naming the key (candidateRenderingAllowList)', refusalTextOf({ ...cedsHubBridging, candidateRenderingAllowList: 'name' }), /'candidateRenderingAllowList'/);
harness.match('a wrong kind is refused naming the key (termKeyForm)', refusalTextOf({ ...cedsHubBridging, termKeyForm: 'urn' }), /'termKeyForm'.*absoluteIri, curie/);
harness.match('a wrong kind is refused naming the key (retrievalTier)', refusalTextOf({ ...cedsHubBridging, retrievalTier: 'galaxy' }), /'retrievalTier'/);
harness.match('a malformed identifier pattern row is refused naming the key', refusalTextOf({ ...cedsHubBridging, promptIdentifierScan: { ...cedsHubBridging.promptIdentifierScan, identifierPatternList: [{ patternName: 'broken' }] } }), /'promptIdentifierScan'/);
harness.match('a null where null is not declared is refused (embeddingModelVersion)', refusalTextOf({ ...cedsHubBridging, embeddingModelVersion: null }), /'embeddingModelVersion'/);

harness.section('(c) CEDS: copied, not invented — each value equals today\'s CEDS-targeting plugins');
const registry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: FORGES_DIR_PATH });
const pluginEntryList = Object.keys(registry.entryByBridgeName).sort().map((bridgeName) => registry.entryByBridgeName[bridgeName]);
const towardHub = (hubToken) => pluginEntryList.filter((oneEntry) => oneEntry.targetHub === hubToken);
const cedsEntryList = towardHub(cedsHubBridging.hubToken);
// SCARLET_ARROW 2026-10-21: the two older pesc260805 plugins keep their own 5-field candidate list as a declared pair override (R3)
const CANDIDATE_LIST_PAIR_OVERRIDE_BRIDGE_NAME_LIST = Object.freeze(['pescCedsDerivedPlugin', 'pescOptionSetCedsDerivedPlugin']);
// ⟪zeroBacklog lane C4, 2026-10-23, ruled BRONZE_CROWN: NAMED lists, not counts, so the next lane sees who is in each set⟫
// the current-generation judged CEDS plugins: they share the hub's candidate list and its identifier scan (was: 'the ten')
// ⟪nextStandards-102326 lane A2, 2026-10-23 (AZURE_MARBLE)⟫ ADDED, in this lane's own table: Open Badges' judged CEDS bridge is current
// generation (the hub's candidate list and identifier scan) and retrieves candidates
const NEXT_STANDARDS_LANE_A_CEDS_PLUGIN_NAME_LIST = Object.freeze(['openbadgesCedsDerivedPlugin']);
// ⟪nextStandards-102326 lane B2, 2026-10-24 (SILVER_SPIRE)⟫ ADDED, in this lane's own table: JEDx's judged CEDS bridge is current generation
// (the hub's candidate list and identifier scan) and retrieves candidates
const NEXT_STANDARDS_LANE_B_CEDS_PLUGIN_NAME_LIST = Object.freeze(['jedxCedsDerivedPlugin']);
// ⟪nextStandards-102326 lane C2, 2026-10-24 (STEEL_MIRROR)⟫ ADDED, in this lane's own table: LIF's judged CEDS bridge is current
// generation (the hub's candidate list and identifier scan) and retrieves candidates
const NEXT_STANDARDS_LANE_C_CEDS_PLUGIN_NAME_LIST = Object.freeze(['lifCedsDerivedPlugin']);
// ⟪nextStandards wave 2 lane E2, 2026-10-24 (HIDDEN_EMBER)⟫ ADDED, in this lane's own table: CASE's judged CEDS bridge is current
// generation (the hub's candidate list and identifier scan) and retrieves candidates
const NEXT_STANDARDS_WAVE2_LANE_E_CEDS_PLUGIN_NAME_LIST = Object.freeze(['caseCedsDerivedPlugin']);
// ⟪nextStandards wave 2 lane F2, 2026-10-24 (OCEAN_SPIRE)⟫ ADDED, in this lane's own table: EduAPI's judged CEDS bridge is current
// generation (the hub's candidate list and identifier scan) and retrieves candidates
const NEXT_STANDARDS_WAVE2_LANE_F_CEDS_PLUGIN_NAME_LIST = Object.freeze(['eduapiCedsDerivedPlugin']);
// ⟪nextStandards-102326 wave 2 lane D2, 2026-10-24 (QUIET_GATE)⟫ ADDED, in this lane's own table: CLR's judged CEDS bridge is current
// generation (the hub's candidate list and identifier scan) and retrieves candidates
const NEXT_STANDARDS_WAVE2_LANE_D_CEDS_PLUGIN_NAME_LIST = Object.freeze(['clrCedsDerivedPlugin']);
// ⟪nextStandards-102326 wave 3 lane H2, 2026-10-24 (MIDNIGHT_JOURNEY)⟫ ADDED, in this lane's own table: OneRoster 1.2's three judged CEDS
// bridges (Rostering, Gradebook, Resources) are current generation (the hub's candidate list and identifier scan) and retrieve candidates
const NEXT_STANDARDS_WAVE3_LANE_H_CEDS_PLUGIN_NAME_LIST = Object.freeze(['onerosterrosteringCedsDerivedPlugin', 'onerostergradebookCedsDerivedPlugin', 'onerosterresourcesCedsDerivedPlugin']);
// ⟪nextStandards-102326 wave 3 lane I2, 2026-10-25 (EBONY_TOWER)⟫ ADDED, in this lane's own table: MedBiquitous's judged CEDS bridge is
// current generation (the hub's candidate list and identifier scan) and retrieves candidates
const NEXT_STANDARDS_WAVE3_LANE_I_CEDS_PLUGIN_NAME_LIST = Object.freeze(['medbiqCedsDerivedPlugin']);
// ⟪odite P2, 2026-12-02 (SPRIGHTLY_OPERA)⟫ ADDED, in this phase's own table: SCD's judged CEDS bridge is current generation (the hub's candidate
// list and identifier scan) and retrieves candidates (cosineTopK-v1 over the property's own vector)
const ODITE_P2_CEDS_PLUGIN_NAME_LIST = Object.freeze(['scdCedsDerivedPlugin']);
const CURRENT_GENERATION_CEDS_PLUGIN_NAME_LIST = Object.freeze([...ODITE_P2_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_LANE_A_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_LANE_B_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_LANE_C_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE2_LANE_E_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE2_LANE_F_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE2_LANE_D_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE3_LANE_H_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE3_LANE_I_CEDS_PLUGIN_NAME_LIST,
	'edfiCedsDerivedPlugin',
	'pescAcademicEportfolio1v0v0CedsDerivedPlugin',
	'pescCollegeTranscript1v7v0CedsDerivedPlugin',
	'pescCollegeTranscript1v8v0CedsDerivedPlugin',
	'pescDocumentRequest1v0v0CedsDerivedPlugin',
	'pescDocumentResponse1v0v0CedsDerivedPlugin',
	'pescHighSchoolTranscript1v6v0CedsDerivedPlugin',
	'pescLearningRecord1v0v0CedsDerivedPlugin',
	'pescTestScoreReport1v1v0CedsDerivedPlugin',
	'pescldPescTermRowCedsDerivedPlugin',
	'pescldPescTermShapeCedsDerivedPlugin',
	'sif260928CedsDerivedPlugin',
]);
// every judged CEDS plugin that retrieves candidates, the two older pesc260805 plugins included (was: 12)
const RETRIEVING_CEDS_PLUGIN_NAME_LIST = Object.freeze([...ODITE_P2_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_LANE_A_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_LANE_B_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_LANE_C_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE2_LANE_E_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE2_LANE_F_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE2_LANE_D_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE3_LANE_H_CEDS_PLUGIN_NAME_LIST, ...NEXT_STANDARDS_WAVE3_LANE_I_CEDS_PLUGIN_NAME_LIST,
	'edfiCedsDerivedPlugin',
	'pescAcademicEportfolio1v0v0CedsDerivedPlugin',
	'pescCedsDerivedPlugin',
	'pescCollegeTranscript1v7v0CedsDerivedPlugin',
	'pescCollegeTranscript1v8v0CedsDerivedPlugin',
	'pescDocumentRequest1v0v0CedsDerivedPlugin',
	'pescDocumentResponse1v0v0CedsDerivedPlugin',
	'pescHighSchoolTranscript1v6v0CedsDerivedPlugin',
	'pescLearningRecord1v0v0CedsDerivedPlugin',
	'pescOptionSetCedsDerivedPlugin',
	'pescTestScoreReport1v1v0CedsDerivedPlugin',
	'pescldPescTermRowCedsDerivedPlugin',
	'pescldPescTermShapeCedsDerivedPlugin',
	'sif260928CedsDerivedPlugin',
]);
const withCandidateList = cedsEntryList.filter((oneEntry) => oneEntry.bridgeDeclaration.renderingAllowList !== undefined);
const candidateMismatchList = withCandidateList.filter((oneEntry) => !sameText(oneEntry.bridgeDeclaration.renderingAllowList.candidate, cedsHubBridging.candidateRenderingAllowList)).map((oneEntry) => oneEntry.bridgeName).sort();
harness.equal('candidate rendering list = every judged CEDS plugin\'s, except the ruled pair overrides', candidateMismatchList.join(','), CANDIDATE_LIST_PAIR_OVERRIDE_BRIDGE_NAME_LIST.slice().sort().join(','));
harness.equal('the candidate list is shared by exactly the named current-generation plugins', withCandidateList.filter((oneEntry) => candidateMismatchList.indexOf(oneEntry.bridgeName) === -1).map((oneEntry) => oneEntry.bridgeName).sort().join(','), CURRENT_GENERATION_CEDS_PLUGIN_NAME_LIST.slice().sort().join(','));
const withScan = cedsEntryList.filter((oneEntry) => oneEntry.bridgeDeclaration.promptIdentifierScan !== undefined);
harness.equal('identifier pattern list = every scanning CEDS plugin\'s, and the scanning plugins are exactly the named current generation', `${withScan.filter((oneEntry) => !sameText(oneEntry.bridgeDeclaration.promptIdentifierScan.identifierPatternList, cedsHubBridging.promptIdentifierScan.identifierPatternList)).map((oneEntry) => oneEntry.bridgeName).join(',')}|${withScan.map((oneEntry) => oneEntry.bridgeName).sort().join(',')}`, `|${CURRENT_GENERATION_CEDS_PLUGIN_NAME_LIST.slice().sort().join(',')}`);
const withRetrieval = cedsEntryList.filter((oneEntry) => oneEntry.bridgeDeclaration.candidateRetrieval !== undefined);
harness.equal('embedding model = every retrieving CEDS plugin\'s, and the retrieving plugins are exactly the named list', `${withRetrieval.filter((oneEntry) => oneEntry.bridgeDeclaration.candidateRetrieval.embeddingModelVersion !== cedsHubBridging.embeddingModelVersion).map((oneEntry) => oneEntry.bridgeName).join(',')}|${withRetrieval.map((oneEntry) => oneEntry.bridgeName).sort().join(',')}`, `|${RETRIEVING_CEDS_PLUGIN_NAME_LIST.slice().sort().join(',')}`);
// the hub's anchor names, read off each plugin's blinding list in ITS order: the names a source stamps when it carries this hub's anchors
const hubAnchorNameSet = new Set(cedsHubBridging.sourceAnchorBlindingNameList);
const anchorBlindingMismatchList = cedsEntryList
	.filter((oneEntry) => oneEntry.bridgeDeclaration.blindingDeclaration.some((oneName) => hubAnchorNameSet.has(oneName)))
	.filter((oneEntry) => !sameText(oneEntry.bridgeDeclaration.blindingDeclaration.filter((oneName) => hubAnchorNameSet.has(oneName)), cedsHubBridging.sourceAnchorBlindingNameList))
	.map((oneEntry) => oneEntry.bridgeName);
harness.equal('hub anchor blinding names = each blinding CEDS plugin\'s, in its order', anchorBlindingMismatchList.join(','), '');
const declaredCedsEntryList = cedsEntryList.filter((oneEntry) => oneEntry.bridgeDeclaration.declaredTargetRuleList !== undefined);
harness.equal('declared CEDS plugins: the frozen count', declaredCedsEntryList.length, DECLARED_PLUGIN_COUNT_BY_HUB_TOKEN.ceds);
harness.equal('declared target rules = each declared CEDS plugin\'s, filtered by its own pair value', declaredRuleMismatchList(declaredCedsEntryList, cedsHubBridging.declaredTargetRuleList).join(','), '');
const remodelRefList = cedsEntryList.map((oneEntry) => oneEntry.bridgeDeclaration.remodelTableRef).filter((oneRef) => oneRef !== null && oneRef !== undefined);
// ⟪zeroBacklog lane D, D3-6, 2026-10-22⟫ ceds14PropertyRemodel's one consumer, sifCedsStandardPlugin, retired with the old SIF forge, so the
// hub now declares a table no shipped plugin names; it is stated here by name (the hub declaration is lane C's file, not edited by lane D)
const REMODEL_REF_WITHOUT_SHIPPED_CONSUMER_LIST = Object.freeze(['ceds14PropertyRemodel']);
harness.equal('remodel table refs = the set the CEDS plugins name, plus the named ones whose consumer retired', canonicalJsonText(Array.from(new Set(remodelRefList.concat(REMODEL_REF_WITHOUT_SHIPPED_CONSUMER_LIST))).sort()), canonicalJsonText(cedsHubBridging.remodelTableRefList.slice().sort()));

harness.section('(d) one hub id list');
const cedsIdListPath = path.join(FORGES_DIR_PATH, cedsHubBridging.hubToken, cedsHubBridging.promptIdentifierScan.identifierListPath);
const perPluginListShaSet = new Set(withScan.map((oneEntry) => sha256OfFile(path.join(FORGES_DIR_PATH, oneEntry.standardKey, oneEntry.bridgeDeclaration.promptIdentifierScan.identifierListPath))));
harness.equal('the ten per-plugin copies are one content', perPluginListShaSet.size, 1);
harness.equal('the hub\'s one list is byte-equal to them', sha256OfFile(cedsIdListPath), Array.from(perPluginListShaSet)[0]);

harness.section('(e) the hub module never requires the bridging file');
const hubSourceFileList = ['ceds', 'ctdl'].map((hubToken) => fs.readFileSync(path.join(FORGES_DIR_PATH, hubToken, `hub${hubToken.charAt(0).toUpperCase()}${hubToken.slice(1)}.js`), 'utf8'))
	.concat(fs.readdirSync(path.join(TREE_ROOT, 'lib', 'hub-framework')).filter((fileName) => fileName.endsWith('.js')).map((fileName) => fs.readFileSync(path.join(TREE_ROOT, 'lib', 'hub-framework', fileName), 'utf8')));
harness.equal('no hub module or hub-framework file reads a HubBridging module', hubSourceFileList.filter((sourceText) => /HubBridging\b/.test(sourceText) && /require\([^)]*HubBridging/.test(sourceText)).length, 0);

harness.section('(f) CTDL: each value equals today\'s CTDL-targeting plugin');
// ⟪zeroBacklog B3 + lane C, rebase 2026-10-23⟫ the DECLARED bridges toward CTDL (those carrying declared target rules): B3's derived
// bridges toward it carry none and are not counted here
const ctdlEntryList = towardHub(ctdlHubBridging.hubToken);
const declaredCtdlEntryList = ctdlEntryList.filter((oneEntry) => oneEntry.bridgeDeclaration.declaredTargetRuleList !== undefined);
harness.equal('declared CTDL plugins: the frozen count', declaredCtdlEntryList.length, DECLARED_PLUGIN_COUNT_BY_HUB_TOKEN.ctdl);
harness.equal('declared target rules = each declared CTDL plugin\'s, filtered by its own pair value', declaredRuleMismatchList(declaredCtdlEntryList, ctdlHubBridging.declaredTargetRuleList).join(','), '');

harness.section('(g) no hub literal in the framework files');
const frameworkFileList = [require.resolve('../hubBridgingContract'), require.resolve('../hubBridgingLoader')];
harness.equal('the contract and the loader name no hub', frameworkFileList.filter((filePath) => /ceds|ctdl/i.test(fs.readFileSync(filePath, 'utf8'))).map((filePath) => path.basename(filePath)).join(','), '');

harness.report();
