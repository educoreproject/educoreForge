#!/usr/bin/env node
'use strict';

// test-stampPromotionKindGate.js — gate for R02-B6 (deep review 2026-11-21; guardFixes Build 1b): -stampPromotion's recipe-kind
// gate covers EVERY promoted name, not only GOLD_EVAL_*. Before, a GOLD_<date> name (GNC-001) or any other non-scratch name
// was stamped over a dev recipe.
//
// PROVES (actions.js promotionKindRefusal, pure but for reading the named recipe):
//   (a) a dev recipe is refused under GOLD_EVAL_*, GOLD_<date>_* and an arbitrary non-DEV name, each naming the kind
//   (b) a golden recipe is admitted under those names; a scratch DEV_* name is not gated
//   ⟪odite P6, 2026-12-05⟫ the tiers are DATA (lib/promotionTierRules.json), and GENTEEL_POSY's conditions:
//   (c) a name carrying no declared tier prefix is REFUSED BY NAME, golden recipe or not (it was admitted under a golden
//       recipe until P6; 'educoreProduction_261130' moved here from (a) and (b) for that reason)
//   (d) a DEMO_ name admits any recipe kind (a composed manifest's recipe is its composition) and its row records the
//       replay alone with buildGateRowsBinding 'notApplicableReplayTier'; every GOLD row still binds the rows file
// RED TWINS (in memory, actions.js double): goldEvalOnlyGate (the fd2f3e0e pattern) -> (a); unknownPrefixAsGold -> (c);
//   demoKindGated -> (d).
// The verb's other Build 1b refusals need a container and are proven against a scratch DEV_ graph (DEVLOG, Build 1b).

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: -stampPromotion gates the recipe kind for every promoted name
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const path = require('path');
const { loadBuildJsDouble } = require('../../../lib/bridge-framework/test/testSupport/bridgeTwinFactories');

const ACTIONS_PATH = path.join(__dirname, '..', 'lib', 'actions.js');
const actionsFor = (mutationList) => (mutationList.length === 0 ? require(ACTIONS_PATH) : loadBuildJsDouble({ buildJsPath: ACTIONS_PATH, mutationList }))();
// recipes of this tree: goldJevFresh is kind dev, goldJevAcceptance2 kind golden (test-recipeSchemaContract pins both)
const DEV_RECIPE_NAME = 'goldJevFresh';
const GOLDEN_RECIPE_NAME = 'goldJevAcceptance2';
const PROMOTED_NAME_LIST = ['GOLD_EVAL_261130', 'GOLD_261130_useCases'];
const UNTIERED_NAME = 'educoreProduction_261130';
const DEMO_NAME = 'DEMO_allPlusOditeScdScd2022';

const conjunctJudgeByRefId = {
	a_everyPromotedNameGated: (mutationList, done) => {
		const actions = actionsFor(mutationList);
		const refusalList = PROMOTED_NAME_LIST.map((containerName) => actions.promotionKindRefusal({ containerName, recipeName: DEV_RECIPE_NAME }));
		const pass = refusalList.every((refusalText, nameIndex) => new RegExp(`recipe '${DEV_RECIPE_NAME}' is kind "dev", which does not permit a promoted name such as '${PROMOTED_NAME_LIST[nameIndex]}'`).test(refusalText));
		done({ pass, detail: refusalList.map((refusalText, nameIndex) => `${PROMOTED_NAME_LIST[nameIndex]}: ${refusalText.slice(0, 90) || 'ADMITTED'}`).join(' | ') });
	},
	b_goldenAdmittedScratchUngated: (mutationList, done) => {
		const actions = actionsFor(mutationList);
		const goldenList = PROMOTED_NAME_LIST.map((containerName) => actions.promotionKindRefusal({ containerName, recipeName: GOLDEN_RECIPE_NAME }));
		const scratchText = actions.promotionKindRefusal({ containerName: 'DEV_gb_materialize_1_1', recipeName: DEV_RECIPE_NAME });
		done({ pass: goldenList.every((refusalText) => refusalText === '') && scratchText === '', detail: `golden: ${JSON.stringify(goldenList)} | DEV_: ${scratchText || 'not gated'}` });
	},
	c_untieredNameRefused: (mutationList, done) => {
		const actions = actionsFor(mutationList);
		const goldenText = actions.promotionKindRefusal({ containerName: UNTIERED_NAME, recipeName: GOLDEN_RECIPE_NAME });
		const devText = actions.promotionKindRefusal({ containerName: UNTIERED_NAME, recipeName: DEV_RECIPE_NAME });
		const pattern = new RegExp(`'${UNTIERED_NAME}' carries none of the tier prefixes in promotionTierRules.json \\(DEV_, DEMO_, GOLD_EVAL_, GOLD_\\)`);
		done({ pass: pattern.test(goldenText) && pattern.test(devText), detail: `golden: ${goldenText.slice(0, 100) || 'ADMITTED'} | dev: ${devText.slice(0, 60) || 'ADMITTED'}` });
	},
	d_demoTierRow: (mutationList, done) => {
		const actions = actionsFor(mutationList);
		const devText = actions.promotionKindRefusal({ containerName: DEMO_NAME, recipeName: 'completeOdite' });
		const demoRow = actions.promotionTierRowFor(DEMO_NAME);
		const goldRowList = PROMOTED_NAME_LIST.map((containerName) => actions.promotionTierRowFor(containerName));
		const pass = devText === '' && demoRow && demoRow.tierName === 'demo' && JSON.stringify(demoRow.requiredEvidenceList) === '["replay"]' && demoRow.buildGateRowsBinding === 'notApplicableReplayTier' && goldRowList.every((oneRow) => oneRow && oneRow.buildGateRowsBinding === 'required' && oneRow.requiredEvidenceList.includes('goldEvalCheck')) && goldRowList[0].tierName === 'goldEval';
		done({ pass, detail: `DEMO_ kind gate: ${devText || 'not gated'}; row ${JSON.stringify(demoRow)}; gold rows ${goldRowList.map((oneRow) => oneRow && oneRow.tierName).join(',')}` });
	},
};
const TWIN_LIST = [
	{ conjunctRefId: 'a_everyPromotedNameGated', twinName: 'goldEvalOnlyGate', find: "	if (tierRow.recipeKindRequirement === 'none') {", replace: "	if (!/^GOLD_EVAL_/.test(`${containerName}`)) {" },
	{ conjunctRefId: 'c_untieredNameRefused', twinName: 'unknownPrefixAsGold', find: '	if (!tierRow) {\n		return promotionTierRefusalFor(containerName);\n	}\n	if (tierRow.recipeKindRequirement', replace: "	if (!tierRow) {\n		return '';\n	}\n	if (tierRow.recipeKindRequirement" },
	{ conjunctRefId: 'd_demoTierRow', twinName: 'demoKindGated', find: "	if (tierRow.recipeKindRequirement === 'none') {", replace: "	if (tierRow.recipeKindRequirement === 'none' && tierRow.tierName !== 'demo') {" },
];

const refIdList = Object.keys(conjunctJudgeByRefId);
let reportedCount = 0; // a dropped callback fails the totals check
const runSequence = (stepList, whenDone) => {
	const nextStep = (stepIndex) => (stepIndex >= stepList.length ? whenDone() : stepList[stepIndex](() => nextStep(stepIndex + 1)));
	nextStep(0);
};
harness.section('BASELINE — the real kind gate passes every conjunct');
runSequence(
	refIdList.map((oneRefId) => (stepDone) => conjunctJudgeByRefId[oneRefId]([], (verdict) => { reportedCount += 1; harness.ok(`${oneRefId} PASS`, verdict.pass, verdict.detail); stepDone(); })),
	() => {
		harness.section('THE TWIN SWEEP — each twin OBSERVED RED under an actions.js double (in memory)');
		runSequence(
			TWIN_LIST.map((oneTwin) => (stepDone) =>
				conjunctJudgeByRefId[oneTwin.conjunctRefId]([{ find: oneTwin.find, replace: oneTwin.replace }], (verdict) => {
					reportedCount += 1;
					harness.ok(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !verdict.pass, verdict.detail);
					harness.note(`RED-OBSERVED ${oneTwin.conjunctRefId} twin='${oneTwin.twinName}' → ${verdict.pass ? 'STILL PASSING' : 'FAIL'}: ${verdict.detail}`);
					stepDone();
				})),
			() => {
				harness.equal('every conjunct and every twin reported (a dropped callback fails here)', reportedCount, refIdList.length + TWIN_LIST.length);
				harness.report();
			},
		);
	},
);
