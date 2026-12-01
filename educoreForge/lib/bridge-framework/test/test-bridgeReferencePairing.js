#!/usr/bin/env node
'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: REFERENCE pairings (odite DR, 2026-12-01) beside hub pairings, and every hub pairing unmoved
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     (a) STANDING: every hub pairing registered at main 1ff37cc0 is registered now with the SAME standardKey, targetHub and
         canonical-declaration sha256, no other hub pairing exists, and every hub bridging file is byte-identical
         (test/acceptance/drExistingHubPairingRoster.json). Re-pin only by a ruling, never to turn a red green.
     (b) the run refuses a reference unless the plugin AND the recipe say 'reference' AND matchBasis is 'declared', and refuses
         a hub pairing the recipe calls a reference; with the run's gate cut, each fault gets through (observed twin)
     (c) the contract and the composer: a reference composes with no hub half; malformed reference rows are refused by name
     (d) the recipe: references[] expands with params.pairingKind 'reference'; an author's own pairingKind is refused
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
const toyBridgeScenario = require('./testSupport/toyBridgeScenario');
const recipeBridgeExpansionLib = require('../../../apps/graph-builder/lib/recipe-bridge-expansion');
const usecaseBridgingLib = require('../../../forges/usecase/bridges/usecaseBridging');
const rosterFixture = require('./acceptance/drExistingHubPairingRoster.json');

const sha256Hex = (text) => crypto.createHash('sha256').update(text).digest('hex');
const DR_REFERENCE_PAIRING_NAME_LIST = Object.freeze(['usecaseCaseReferenceCaseDeclaredCorrespondence', 'usecaseCtdlasnReferenceCtdlasnDeclaredCorrespondence', 'usecaseEdfiReferenceEdfiDeclaredCorrespondence', 'usecaseScdReferenceScdDeclaredCorrespondence']);

// ---------------------------------------------------------------------------------------------------------------------------
harness.section('(a) STANDING: every hub pairing and hub bridging file is byte-identical to the 1ff37cc0 roster');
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
harness.equal('the reference pairings are exactly the DR four, each declared, no judge words, no hub half', entryList.filter((oneEntry) => oneEntry.bridgeDeclaration.pairingKind !== undefined).map((oneEntry) => `${oneEntry.bridgeName}:${oneEntry.bridgeDeclaration.pairingKind}:${oneEntry.bridgeDeclaration.matchBasis}:${JSON.stringify(oneEntry.judgeWording)}:${hubBridgingDigestByToken[oneEntry.targetHub] === undefined}`).join(','), DR_REFERENCE_PAIRING_NAME_LIST.map((bridgeName) => `${bridgeName}:reference:declared:null:true`).join(','));

// ---------------------------------------------------------------------------------------------------------------------------
harness.section('(b) the run: a reference reaches only the declared path; a hub pairing cannot pose as one');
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
const asReferencePlugin = (scenario, matchBasisOverride) => {
	const toyEntry = pluginRegistryLib.buildRegistryFromDirectory({ forgesDirPath: toyBridgeScenario.FIXTURE_FORGES_DIR }).entryByBridgeName[toyBridgeName];
	scenario.pluginModuleOverrides[toyBridgeName] = {
		bridgeDeclaration: { ...toyEntry.bridgeDeclaration, pairingKind: 'reference', ...(matchBasisOverride === undefined ? {} : { matchBasis: matchBasisOverride }) },
		bridgeTarget: { targetHub: toyEntry.targetHub, judgeWording: null, pairingKind: 'reference' },
	};
};
const FAULT_LIST = [
	{ faultName: 'a hub pairing the recipe runs as a reference', mutate: (scenario) => { scenario.spec.config.pairingKind = 'reference'; }, refusalRe: /is a hub pairing but the recipe runs it as a reference pairing/ },
	{ faultName: 'a reference whose matchBasis is not declared', mutate: (scenario) => { asReferencePlugin(scenario); scenario.spec.config.pairingKind = 'reference'; }, refusalRe: /is a reference pairing with matchBasis '[a-zA-Z]+'; a reference is matchBasis 'declared' only/ },
	{ faultName: 'a reference the recipe runs as a hub pairing', mutate: (scenario) => { asReferencePlugin(scenario); }, refusalRe: /is a reference pairing but the recipe runs it as a hub pairing/ },
];
const sequence = [];
FAULT_LIST.forEach((oneFault) => {
	sequence.push((done) => runFault(oneFault, done));
	sequence.push((done) => runFault({ ...oneFault, gateCut: true }, done));
});
harness.equal('pairingKindRunRefusal admits an agreeing declared reference', bridgePluginContractLib.pairingKindRunRefusal({ bridgeDeclaration: { bridgeName: 'x', pairingKind: 'reference', matchBasis: 'declared' }, runConfig: { pairingKind: 'reference' } }), '');
harness.equal('pairingKindRunRefusal admits a hub pairing the recipe leaves unmarked', bridgePluginContractLib.pairingKindRunRefusal({ bridgeDeclaration: { bridgeName: 'x', matchBasis: 'derived' }, runConfig: {} }), '');

const afterRun = () => {
	// -----------------------------------------------------------------------------------------------------------------------
	harness.section('(c) the contract and the composer');
	const usecaseBridging = usecaseBridgingLib.standardBridging;
	const composeWith = (standardBridging) => bridgeComposerLib.composePluginModuleList({ standardBridging, bridgeHooksByFacetName: usecaseBridgingLib.bridgeHooksByFacetName, hubBridgingByToken: { ceds: require('../../../forges/ceds/lib/cedsHubBridging').hubBridging, ctdl: require('../../../forges/ctdl/lib/ctdlHubBridging').hubBridging }, bundleDirName: 'usecase' });
	const composed = composeWith(usecaseBridging);
	const referenceModuleList = (composed.pluginModuleList || []).filter((oneModule) => oneModule.bridgeDeclaration.pairingKind === 'reference');
	harness.equal('the use case composes four references, in facet order', referenceModuleList.map((oneModule) => `${oneModule.bridgeDeclaration.bridgeName}->${oneModule.bridgeTarget.targetHub}`).join(','), 'usecaseCaseReferenceCaseDeclaredCorrespondence->case,usecaseCtdlasnReferenceCtdlasnDeclaredCorrespondence->ctdlasn,usecaseEdfiReferenceEdfiDeclaredCorrespondence->edfi,usecaseScdReferenceScdDeclaredCorrespondence->scd');
	harness.ok('each reference takes its OWN rules and blinding, no hub key, judgeWording null', referenceModuleList.length === 4 && referenceModuleList.every((oneModule) => JSON.stringify(oneModule.bridgeDeclaration.declaredTargetRuleList) === JSON.stringify([{ ruleKind: 'stableIdTemplate', pattern: '^(.+)$', stableIdTemplate: '{1}' }]) && JSON.stringify(oneModule.bridgeDeclaration.blindingDeclaration) === '["citedIdentifier"]' && oneModule.bridgeDeclaration.remodelTableRef === null && oneModule.bridgeDeclaration.candidateRetrieval === undefined && oneModule.bridgeDeclaration.promptIdentifierScan === undefined && oneModule.bridgeTarget.judgeWording === null));
	const withFacet = (facetEdit) => ({ ...usecaseBridging, facetList: usecaseBridging.facetList.map((oneFacet) => (oneFacet.facetName === 'ScdReference' ? facetEdit(oneFacet) : oneFacet)) });
	const refusalOf = (standardBridging) => String((composeWith(standardBridging).error || {}).message);
	harness.match('a reference facet whose matchBasis is not declared is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, declarationTemplate: { ...oneFacet.declarationTemplate, matchBasis: 'derived' } }))), /declares references with matchBasis "derived"/);
	harness.match('a token that is both a hub pair and a reference is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByHubToken: { scd: usecaseBridging.facetList[0].pairByHubToken.ceds } }))), /names 'scd' as both a hub pair and a reference/);
	harness.match('a reference row blinding by hub anchor is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByReferenceToken: { scd: { ...oneFacet.pairByReferenceToken.scd, blindingOrder: [{ hubAnchor: 0 }] } } }))), /blindingOrder must be a list of plain field names/);
	harness.match('a reference row with an unanchored rule is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByReferenceToken: { scd: { ...oneFacet.pairByReferenceToken.scd, declaredTargetRuleList: [{ ruleKind: 'stableIdTemplate', pattern: '(.+)', stableIdTemplate: '{1}' }] } } }))), /pattern must be a non-empty regular expression anchored/);
	harness.match('a reference row with an unknown key is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByReferenceToken: { scd: { ...oneFacet.pairByReferenceToken.scd, candidateRetrieval: null } } }))), /carries unknown key 'candidateRetrieval'/);
	harness.match('an empty pairByReferenceToken is refused', refusalOf(withFacet((oneFacet) => ({ ...oneFacet, pairByReferenceToken: {} }))), /pairByReferenceToken is not a non-empty object/);
	harness.match('a registered reference whose bridgeTarget carries judge words is refused', String((bridgePluginContractLib.validateBridgeTarget({ bridgeTarget: { targetHub: 'scd', judgeWording: { toolCandidateNoun: 'SCD candidate' }, pairingKind: 'reference' } }) || {}).message), /a reference pairing states judgeWording null/);
	harness.equal('standardBridgingContract lists the optional facet key', standardBridgingContractLib.FACET_OPTIONAL_KEY_LIST.join(','), 'pairByReferenceToken');

	// -----------------------------------------------------------------------------------------------------------------------
	harness.section('(d) the recipe: references[] expands to a reference pairing');
	const standardBridgingFor = (sourceToken) => pluginRegistryLib.standardBridgingFor({ forgesDirPath: FORGES_DIR_PATH, standardKey: sourceToken });
	const expanded = recipeBridgeExpansionLib.expandRecipeBridges({ recipe: { bridges: [{ source: 'usecase', references: ['scd'], dependencies: ['usecase', 'scd', 'ceds'], facet: 'ScdReference' }] }, standardBridgingFor });
	harness.equal('the expanded entry names the target in its plumbing slot, with params.pairingKind', JSON.stringify(expanded.recipe && expanded.recipe.bridges), JSON.stringify([{ source: 'usecase', hub: 'scd', bridge: 'usecaseScdReferenceScdDeclaredCorrespondence', dependencies: ['usecase', 'scd', 'ceds'], params: { pairingKind: 'reference' } }]));
	const expansionRefusalOf = (bridgeEntry) => String((recipeBridgeExpansionLib.expandRecipeBridges({ recipe: { bridges: [bridgeEntry] }, standardBridgingFor }).error || {}).message);
	harness.match('an author stating pairingKind in params is refused', expansionRefusalOf({ source: 'usecase', hubs: ['ceds'], dependencies: ['usecase', 'ceds'], facet: '', params: { pairingKind: 'reference' } }), /params states pairingKind "reference"/);
	harness.match('an entry naming both hubs and references is refused', expansionRefusalOf({ source: 'usecase', references: ['scd'], hubs: ['ceds'], dependencies: ['usecase', 'scd'], facet: 'ScdReference' }), /names references\[\] and also \[hubs\]/);
	harness.match('a reference the facet does not declare is refused', expansionRefusalOf({ source: 'usecase', references: ['case'], dependencies: ['usecase', 'case'], facet: 'ScdReference' }), /does not reference \[case\]; it declares \[scd\]/);
	harness.match('a hub facet cannot be named in references[]', expansionRefusalOf({ source: 'usecase', references: ['ceds'], dependencies: ['usecase', 'ceds'], facet: '' }), /does not reference \[ceds\]; it declares \[\]/);

	// -----------------------------------------------------------------------------------------------------------------------
	harness.section('(e) the use-case walk and the exact-node rule');
	const citationNode = (citedStandard, citedIdentifier, stableId) => ({ stableId, properties: { citedStandard, citedIdentifier, referenceKind: 'element', resolutionAnchor: 'graph', linkageStatus: 'linked' } });
	const walkOf = (facetName, nodeList, done) => usecaseBridgingLib.bridgeHooksByFacetName[facetName].walkSourceAssertions({ sourceChannelPathByKey: {}, sourceReader: { readSourceNodes: (unusedArgs, cb) => cb('', nodeList) }, xLog: { status: () => {} } }, done);
	const nodeList = [citationNode('EdFi', 'edfi:domainEntity/LearningStandard', 'usecase:ref/EdFi/edfi:domainEntity%2FLearningStandard'), citationNode('CEDS', 'C200079', 'usecase:ref/CEDS/C200079')];
	walkOf('EdfiReference', nodeList, (walkError, walked) => {
		harness.equal('the EdFi reference facet walks only its citation, raw target = the identifier VERBATIM (not the percent-encoded local part)', walkError ? walkError : walked.assertionList.map((oneAssertion) => `${oneAssertion.subjectIdentity.stableId}=>${oneAssertion.rawTargetList[0].rawValue}`).join(','), 'usecase:ref/EdFi/edfi:domainEntity%2FLearningStandard=>edfi:domainEntity/LearningStandard');
		walkOf('', nodeList.concat([citationNode('Gadget', 'gadget:Thing', 'usecase:ref/Gadget/gadget:Thing')]), (unmappedError) => {
			harness.match('a graph-anchored linked citation of an unmapped standard is REFUSED, naming it and what to do', String(unmappedError), /usecase:ref\/Gadget\/gadget:Thing \(Gadget\).*add a reference facet for each such standard: name it in referenceTargetTokenByCitedStandard/);
			const targetIndex = declaredTargetResolutionLib.targetIndexFor({ targetRecordList: [{ stableId: 'edfi:domainEntity/LearningStandard', properties: {} }, { stableId: 'edfi:domainEntity/LearningStandardX', properties: {} }], targetEdgeList: [] });
			const ruleList = referenceModuleList.length ? referenceModuleList[0].bridgeDeclaration.declaredTargetRuleList : [];
			harness.equal('the rule lands on the exact node', JSON.stringify(declaredTargetResolutionLib.resolveDeclaredTarget({ ruleList, rawTarget: 'edfi:domainEntity/LearningStandard', targetIndex }).stableIdList), '["edfi:domainEntity/LearningStandard"]');
			harness.equal('a target one character off names NO node (an orphan), never the near match', JSON.stringify(declaredTargetResolutionLib.resolveDeclaredTarget({ ruleList, rawTarget: 'edfi:domainEntity/LearningStandarx', targetIndex }).stableIdList), '[]');
			harness.report();
		});
	});
};
const runSequence = (index) => (index >= sequence.length ? afterRun() : sequence[index](() => runSequence(index + 1)));
runSequence(0);
