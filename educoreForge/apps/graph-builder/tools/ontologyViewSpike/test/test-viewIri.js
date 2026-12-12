#!/usr/bin/env node
'use strict';

// test-viewIri.js — step 3: the IRI of every individual in the view.
//
// PROVES:
//   (a) a CEDS element gets the minted edc:CEDS/14.0.0.0/ceds:P000033 form, NOT CEDS's own IRI (finding 4: what nodeIriFor gives)
//   (b) an Ed-Fi element mints under its _source and version (the convention measured on the demo graph: the stored assertionId
//       recomputes with standardName = _source)
//   (c) a meaning's stored stableId is its IRI only if it parses as kind 'meaning'; an assertionId only as 'assertion'
//   (d) Hub and StandardVersion get view-only IRIs under urn:educore:view:, parts encoded, none defaulted
//   (e) Judgment: judge + judged subject + meaning; two bridges with different relations about one judged pair give ONE
//       judgment address; a relation offered as a part is refused by name (D10)
//   (f) the judge and the decision block mint as agentJudge and decisionSchemaBlock
// RED TWINS: element IRI via nodeIriFor; the judgment accepts (and ignores) a stray relation; the relation joins the address.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: view IRIs (minted, stored, view-only)
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
const path = require('path');
const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(TREE_ROOT, 'test', 'testLib', 'harness'))(moduleName);
const { SPIKE_DIRECTORY_PATH, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'viewIri.js');
const CEDS_NATIVE_IRI = 'https://w3id.org/CEDStandards/terms/P000033';
const MEANING_IRI = 'https://w3id.org/EDUcore/CEDStandards/hub/14.0.0.0/99b1ffc275e8c02b5fe25db3b006bfe3d5f11f9acfc70bb631ba0ad9a5c698e9';
const ASSERTION_IRI = 'https://w3id.org/EDUcore/assertion/1a1e9d161672c044778dbd92862263ea9b1a852109b8e65ff969d2699291e583/645da3ede1b4f75e3041ca07ac3b43ca66433bbcd72aab4143f4a7f3c232e9d2';
const JUDGE_IDENTITY = 'jev:jev-1.13.0:data:cfg-03f64470322c';

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const viewIri = require(modulePath);
	const cedsElement = viewIri.elementIriFor({ sourceKey: 'CEDS', standardVersion: '14.0.0.0', stableId: CEDS_NATIVE_IRI });
	const edfiElement = viewIri.elementIriFor({ sourceKey: 'EdFi', standardVersion: '5.2.0', stableId: 'edfi:property/abstractEntity.EducationOrganization.NameOfInstitution' });
	const judge = viewIri.judgeIriFor(JUDGE_IDENTITY);
	const bridgeList = [
		{ judgeIri: judge.iri, judgedSubjectIri: edfiElement.iri, meaningIri: MEANING_IRI, relation: 'EXACT_MATCH' },
		{ judgeIri: judge.iri, judgedSubjectIri: edfiElement.iri, meaningIri: MEANING_IRI, relation: 'CLOSE_MATCH' },
	];
	const judgmentOfBridge = ({ judgeIri, judgedSubjectIri, meaningIri }) => viewIri.judgmentViewIriFor({ judgeIri, judgedSubjectIri, meaningIri });
	const judgmentList = bridgeList.map(judgmentOfBridge);
	const otherMeaningJudgment = viewIri.judgmentViewIriFor({ judgeIri: judge.iri, judgedSubjectIri: edfiElement.iri, meaningIri: `${MEANING_IRI.slice(0, -1)}0` });
	const withRelation = viewIri.judgmentViewIriFor(bridgeList[0]);
	const hub = viewIri.hubViewIriFor({ hubName: 'CTDL', version: 'Release 20260927' });
	const layerIri = viewIri.standardLayerViewIriFor({ stableId: 'https://w3id.org/EDUcore/CEDStandards/layer/guide/14/' });
	const clueIri = viewIri.graphClueViewIriFor({ stableId: 'usagePattern:whereDoIStart' });
	const noClue = viewIri.graphClueViewIriFor({});
	return [
		check('a layer and a clue get view-only addresses, each part percent-encoded', layerIri.iri === 'urn:educore:view:standardLayer/https%3A%2F%2Fw3id.org%2FEDUcore%2FCEDStandards%2Flayer%2Fguide%2F14%2F' && clueIri.iri === 'urn:educore:view:graphClue/usagePattern%3AwhereDoIStart', JSON.stringify([layerIri, clueIri])),
		check('a clue with no stableId is refused by name', /graphClue part 1 is absent/.test(noClue.error || ''), JSON.stringify(noClue)),
		check('a CEDS element gets the minted edc:CEDS/14.0.0.0/ceds:P000033 form', cedsElement.iri === 'https://w3id.org/EDUcore/CEDS/14.0.0.0/ceds:P000033', JSON.stringify(cedsElement)),
		check('a CEDS element is NOT given CEDS\'s own IRI', cedsElement.iri !== CEDS_NATIVE_IRI, JSON.stringify(cedsElement)),
		check('an Ed-Fi element mints under _source and version', edfiElement.iri === 'https://w3id.org/EDUcore/EdFi/5.2.0/edfi:property/abstractEntity.EducationOrganization.NameOfInstitution', JSON.stringify(edfiElement)),
		check('a stored meaning IRI that parses as a meaning is kept', viewIri.meaningIriFor(MEANING_IRI).iri === MEANING_IRI, JSON.stringify(viewIri.meaningIriFor(MEANING_IRI))),
		check('an assertionId offered as a meaning is refused', /does not parse as address kind 'meaning'/.test(viewIri.meaningIriFor(ASSERTION_IRI).error), JSON.stringify(viewIri.meaningIriFor(ASSERTION_IRI))),
		check('a stored assertionId is the assertion IRI', viewIri.assertionIriFor(ASSERTION_IRI).iri === ASSERTION_IRI, JSON.stringify(viewIri.assertionIriFor(ASSERTION_IRI))),
		check('a hub gets a view-only IRI, parts encoded', hub.iri === 'urn:educore:view:hub/CTDL/Release%2020260927', JSON.stringify(hub)),
		check('a standard version gets a view-only IRI', viewIri.standardVersionViewIriFor({ sourceKey: 'SCD-2022', version: '1.0' }).iri === 'urn:educore:view:standardVersion/SCD-2022/1.0', JSON.stringify(viewIri.standardVersionViewIriFor({ sourceKey: 'SCD-2022', version: '1.0' }))),
		check('a view-only part is never defaulted', /absent/.test(viewIri.hubViewIriFor({ hubName: 'CEDS' }).error || ''), JSON.stringify(viewIri.hubViewIriFor({ hubName: 'CEDS' }))),
		check('the judge mints as agentJudge', judge.iri === 'https://w3id.org/EDUcore/agent/judge/jev:jev-1.13.0:data:cfg-03f64470322c', JSON.stringify(judge)),
		check('the decision block mints as decisionSchemaBlock', viewIri.decisionBlockIriFor('1a1e9d161672c044778dbd92862263ea9b1a852109b8e65ff969d2699291e583').iri === 'https://w3id.org/EDUcore/decisionSchemaBlock/sha256/1a1e9d161672c044778dbd92862263ea9b1a852109b8e65ff969d2699291e583', JSON.stringify(viewIri.decisionBlockIriFor('1a1e9d161672c044778dbd92862263ea9b1a852109b8e65ff969d2699291e583'))),
		check('two bridges with different relations about one judged pair report ONE judgment', judgmentList.every((one) => one.iri) && judgmentList[0].iri === judgmentList[1].iri && /^urn:educore:view:judgment\/[0-9a-f]{64}$/.test(judgmentList[0].iri), JSON.stringify(judgmentList)),
		check('another meaning is another judgment', otherMeaningJudgment.iri && otherMeaningJudgment.iri !== judgmentList[0].iri, JSON.stringify(otherMeaningJudgment)),
		check('a relation offered as a judgment part is refused by name', /no part 'relation'/.test(withRelation.error || ''), JSON.stringify(withRelation)),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'elementViaNodeIriFor', fromText: "const minted = edcUri.mint({ kind: 'element', standardName: sourceKey, standardVersion, elementStableId: stableId });", toText: "const minted = ((found) => (found.error ? found : { uri: found.iri }))(require(EDC_URI_PATH.replace('edcUri.js', 'assertionIdentity.js')).nodeIriFor({ stableId, standardName: sourceKey, standardVersion }));", expectRedLabel: 'a CEDS element is NOT given CEDS\'s own IRI' },
		{ twinName: 'judgmentIgnoresStrayRelation', fromText: 'if (strayPartName !== undefined) {', toText: 'if (false) {', expectRedLabel: 'a relation offered as a judgment part is refused by name' },
		{ twinName: 'relationInJudgmentAddress', fromText: "const JUDGMENT_PART_NAME_LIST = ['judgeIri', 'judgedSubjectIri', 'meaningIri'];", toText: "const JUDGMENT_PART_NAME_LIST = ['judgeIri', 'judgedSubjectIri', 'meaningIri', 'relation'];", expectRedLabel: 'two bridges with different relations about one judged pair report ONE judgment' },
	],
});
harness.report();
