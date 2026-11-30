#!/usr/bin/env node
'use strict';

// test-stampPromotionKindGate.js — gate for R02-B6 (deep review 2026-11-21; guardFixes Build 1b): -stampPromotion's recipe-kind
// gate covers EVERY promoted name, not only GOLD_EVAL_*. Before, a GOLD_<date> name (GNC-001) or any other non-scratch name
// was stamped over a dev recipe.
//
// PROVES (actions.js promotionKindRefusal, pure but for reading the named recipe):
//   (a) a dev recipe is refused under GOLD_EVAL_*, GOLD_<date>_* and an arbitrary non-DEV name, each naming the kind
//   (b) a golden recipe is admitted under those names; a scratch DEV_* name is not gated
// RED TWIN (in memory, actions.js double): goldEvalOnlyGate (the fd2f3e0e pattern) -> (a).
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
const PROMOTED_NAME_LIST = ['GOLD_EVAL_261130', 'GOLD_261130_useCases', 'educoreProduction_261130'];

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
};
const TWIN_LIST = [
	{ conjunctRefId: 'a_everyPromotedNameGated', twinName: 'goldEvalOnlyGate', find: '	if (PROMOTION_EXEMPT_NAME_PATTERN.test(`${containerName}`)) {', replace: '	if (!/^GOLD_EVAL_/.test(`${containerName}`)) {' },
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
