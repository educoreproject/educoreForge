#!/usr/bin/env node
'use strict';

// test-manifestOrderRule.js — gates for manifest-order-rule.js and its three call sites (educoreOntologyForge Phase 4,
// MODEST_TRINKET for NIMBLE_MANTEL, 2026-12-12). Work order D11: where a manifest holds the ontology's base block, it holds
// the lowest position; refused by name otherwise, never reordered.
//
// HERMETIC: no docker, no voyage, no judge, never the canonical store.
//
// PROVES (the judge, manifest-order-rule.js):
//   a_ontologyFirstAdmitted       ontology at position 0 (recipe standards[0]; manifest member 0) is admitted
//   b_ontologySecondRefused       ontology at standards[1] / member 1 is refused naming rule, standard key and position
//   c_withoutOntologyAdmitted     a list without the ontology is admitted (completeness is a deploy choice)
//   d_onlyTheBaseCounts           an ontology LAYER or a relationship naming the ontology never counts as the ontology
//   e_unparseableBaseRefused      a standardBase member whose subject does not parse is refused by name, not guessed at
//   f_malformedRulesThrow         a rules document lacking a field, carrying a stranger, or ruling one standard twice throws
//   g_compositionShapes           the composition case as a member list: ontology-only base + many additions admitted;
//                                 a base without the ontology with the ontology added after it refused
// PROVES (the call sites):
//   h_recipeCallSite              recipe.js validateRecipe: ontology at standards[1] is a referential error naming the rule;
//                                 standards[0] and a recipe without the ontology are valid
// RED TWINS (the module compiled in memory with one named mutation each): see TWIN_LIST.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gates for manifest-order-rule.js and its call sites (recipe.js, build.js, compose-manifest.js)
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     Judges member lists, recipes and compositions against manifestOrderRules.json. Every refusal is watched firing; every
     gate has a twin observed red.
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const path = require('path');
const { loadBuildJsDouble } = require('../../../lib/bridge-framework/test/testSupport/bridgeTwinFactories');

const RULE_MODULE_PATH = path.join(__dirname, '..', 'lib', 'manifest-order-rule.js');
const RECIPE_MODULE_PATH = path.join(__dirname, '..', 'lib', 'recipe.js');

const ONTOLOGY_STANDARD_KEY = 'educoredmeontology';
const ONTOLOGY_BASE_SUBJECT = 'educoredmeontology@0_1_base';
const RULE_REFUSAL_PATTERN = /rule 'ontologyFirst' \(manifestOrderRules\.json\): standard 'educoredmeontology' must hold the lowest position/;

// ---- the module under test, real or doubled ----
const moduleSetFor = (twinList) => {
	const twinListFor = (modulePath) => twinList.filter((oneTwin) => oneTwin.modulePath === modulePath);
	const moduleFor = (modulePath) => (twinListFor(modulePath).length === 0 ? require(modulePath) : loadBuildJsDouble({ buildJsPath: modulePath, mutationList: twinListFor(modulePath) }));
	return {
		orderRuleJudge: moduleFor(RULE_MODULE_PATH),
		recipeLib: moduleFor(RECIPE_MODULE_PATH)(),
	};
};

// ---- fixtures ----
const recipeOf = (tokenList) => ({ recipeName: `fixture_${tokenList.join('_')}`, standards: tokenList.map((oneToken) => ({ token: oneToken, version: 'current' })) });
const baseMember = (standardKey, position) => ({ subject: `${standardKey}@1_0_base`, kind: 'standardBase', position });
const ontologyMember = (position) => ({ subject: ONTOLOGY_BASE_SUBJECT, kind: 'standardBase', position });
const relationshipMember = (position) => ({ subject: 'ceds@14_0_0_0_rel_educoredmeontology@0_1_bridge', kind: 'relationship', position });
const ontologyLayerMember = (position) => ({ subject: 'educoredmeontology@0_1_layer_shapes@0_1', kind: 'layer', position });
const verdictOf = (pass, detail) => ({ pass, detail });
const isRefusal = (refusalText) => typeof refusalText === 'string' && refusalText !== '';

// ---- the conjuncts: each judges with the module set it is handed and answers { pass, detail } ----
const conjunctJudgeByRefId = {
	a_ontologyFirstAdmitted: ({ orderRuleJudge }, done) => {
		const recipeRefusal = orderRuleJudge.recipeOrderRefusalOf({ recipe: recipeOf([ONTOLOGY_STANDARD_KEY, 'ceds']) });
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [ontologyMember(0), baseMember('ceds', 1), relationshipMember(2)], judgedText: 'fixture manifest' });
		done(verdictOf(recipeRefusal === '' && manifestRefusal === '', `recipe: ${JSON.stringify(recipeRefusal)}; manifest: ${JSON.stringify(manifestRefusal)}`));
	},
	b_ontologySecondRefused: ({ orderRuleJudge }, done) => {
		const recipeRefusal = orderRuleJudge.recipeOrderRefusalOf({ recipe: recipeOf(['ceds', ONTOLOGY_STANDARD_KEY]) });
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), ontologyMember(1)], judgedText: 'fixture manifest' });
		const recipeNamed = isRefusal(recipeRefusal) && RULE_REFUSAL_PATTERN.test(recipeRefusal) && /standards\[1\] 'educoredmeontology' is at position 1/.test(recipeRefusal);
		const manifestNamed = isRefusal(manifestRefusal) && RULE_REFUSAL_PATTERN.test(manifestRefusal) && /base block 'educoredmeontology@0_1_base' is at position 1; the lowest position, 0, is held by base block 'ceds@1_0_base'/.test(manifestRefusal);
		done(verdictOf(recipeNamed && manifestNamed, `recipe: ${recipeRefusal}\nmanifest: ${manifestRefusal}`));
	},
	c_withoutOntologyAdmitted: ({ orderRuleJudge }, done) => {
		const recipeRefusal = orderRuleJudge.recipeOrderRefusalOf({ recipe: recipeOf(['ceds', 'ctdl']) });
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), baseMember('ctdl', 1), relationshipMember(2)], judgedText: 'fixture manifest' });
		done(verdictOf(recipeRefusal === '' && manifestRefusal === '', `recipe: ${JSON.stringify(recipeRefusal)}; manifest: ${JSON.stringify(manifestRefusal)}`));
	},
	d_onlyTheBaseCounts: ({ orderRuleJudge }, done) => {
		// the ontology's own layer and a bridge naming the ontology sit late; only the base block is judged
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [ontologyMember(0), baseMember('ceds', 1), ontologyLayerMember(2), relationshipMember(3)], judgedText: 'fixture manifest' });
		// and a relationship alone (no ontology base) is no ontology at all
		const relationshipOnlyRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), relationshipMember(1)], judgedText: 'fixture manifest' });
		done(verdictOf(manifestRefusal === '' && relationshipOnlyRefusal === '', `with layer: ${JSON.stringify(manifestRefusal)}; relationship only: ${JSON.stringify(relationshipOnlyRefusal)}`));
	},
	e_unparseableBaseRefused: ({ orderRuleJudge }, done) => {
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), { subject: 'educoredmeontology.base', kind: 'standardBase', position: 1 }], judgedText: 'fixture manifest' });
		done(verdictOf(isRefusal(manifestRefusal) && /'educoredmeontology\.base' is a standardBase whose subject does not parse/.test(manifestRefusal), manifestRefusal));
	},
	f_malformedRulesThrow: ({ orderRuleJudge }, done) => {
		const goodRule = { ruleName: 'ontologyFirst', standardKey: ONTOLOGY_STANDARD_KEY, reasonText: 'fixture' };
		const faultCaseList = [
			{ caseName: 'no list', manifestOrderRules: {}, pattern: /lowestPositionRuleList, a list/ },
			{ caseName: 'blank reasonText', manifestOrderRules: { lowestPositionRuleList: [{ ...goodRule, reasonText: ' ' }] }, pattern: /lacks non-blank reasonText/ },
			{ caseName: 'stranger field', manifestOrderRules: { lowestPositionRuleList: [{ ...goodRule, position: 0 }] }, pattern: /undeclared field\(s\) position/ },
			{ caseName: 'upper-case standardKey', manifestOrderRules: { lowestPositionRuleList: [{ ...goodRule, standardKey: 'EDUcoreDmeOntology' }] }, pattern: /not a lower-case standard token/ },
			{ caseName: 'one standard ruled twice', manifestOrderRules: { lowestPositionRuleList: [goodRule, { ...goodRule, ruleName: 'again' }] }, pattern: /ruled twice: educoredmeontology/ },
		];
		const missList = faultCaseList
			.map((oneCase) => {
				const thrownMessage = (() => {
					try {
						orderRuleJudge.makeManifestOrderJudge({ manifestOrderRules: oneCase.manifestOrderRules });
						return '';
					} catch (constructionError) {
						return constructionError.message;
					}
				})();
				return oneCase.pattern.test(thrownMessage) ? '' : `${oneCase.caseName}: ${thrownMessage ? `threw '${thrownMessage}'` : 'did not throw'}`;
			})
			.filter(Boolean);
		done(verdictOf(missList.length === 0, missList.join('; ')));
	},
	g_compositionShapes: ({ orderRuleJudge }, done) => {
		// as planComposition lays a plan out: the base's members, then the additions (bases, layers, relationships)
		const manyAdditionList = Array.from({ length: 97 }, (unused, additionIndex) =>
			additionIndex < 60 ? baseMember(`std${String.fromCharCode(97 + (additionIndex % 26))}${additionIndex}`.replace(/[0-9]/g, (digit) => String.fromCharCode(97 + Number(digit))), additionIndex + 1) : relationshipMember(additionIndex + 1),
		);
		const admitRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [ontologyMember(0)].concat(manyAdditionList), judgedText: 'composition fixture (ontology-only base + 97 additions)' });
		const addedLateRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), baseMember('ctdl', 1), ontologyMember(2)], judgedText: 'composition fixture (ontology added to a base without it)' });
		done(
			verdictOf(
				admitRefusal === '' && isRefusal(addedLateRefusal) && /base block 'educoredmeontology@0_1_base' is at position 2/.test(addedLateRefusal),
				`admit: ${JSON.stringify(admitRefusal)}; added late: ${addedLateRefusal}`,
			),
		);
	},
	h_recipeCallSite: ({ recipeLib }, done) => {
		// validateRecipe's referential layer, the one -validate and -build both gate on (actions.js readAndValidate)
		const fullRecipeOf = (tokenList) => ({ schemaVersion: '1.0.0', kind: 'dev', description: 'fixture', hubs: [], bridges: [], ...recipeOf(tokenList) });
		const verdictFor = (tokenList) => recipeLib.validateRecipe(fullRecipeOf(tokenList), { contentValidation: true, availableForges: [ONTOLOGY_STANDARD_KEY, 'ceds'] });
		const firstVerdict = verdictFor([ONTOLOGY_STANDARD_KEY, 'ceds']);
		const swappedVerdict = verdictFor(['ceds', ONTOLOGY_STANDARD_KEY]);
		const withoutVerdict = verdictFor(['ceds']);
		const swappedNamed = !swappedVerdict.valid && swappedVerdict.layers.referential.errors.some((oneError) => /^referential: manifest-order-rule: recipe 'fixture_ceds_educoredmeontology' REFUSED: /.test(oneError) && RULE_REFUSAL_PATTERN.test(oneError));
		done(verdictOf(firstVerdict.valid && withoutVerdict.valid && swappedNamed, `first: ${JSON.stringify(firstVerdict.errors)}; swapped: ${JSON.stringify(swappedVerdict.errors)}; without: ${JSON.stringify(withoutVerdict.errors)}`));
	},
};

// ---- the twins: one named mutation each, and the conjunct that must go red under it ----
const TWIN_LIST = [
	{ twinName: 'judge never refuses', conjunctRefId: 'b_ontologySecondRefused', modulePath: RULE_MODULE_PATH, find: "return refusalList.length ? `${moduleName}: ${judgedText} REFUSED: ${refusalList.join('; ')}` : '';", replace: "return '';" },
	{ twinName: 'misplacement never detected', conjunctRefId: 'b_ontologySecondRefused', modulePath: RULE_MODULE_PATH, find: 'const misplacedList = ruledMemberList.filter((oneMember) => oneMember !== lowestMember);', replace: 'const misplacedList = ruledMemberList.filter((oneMember) => oneMember.position > rankedMemberList.length);' },
	{ twinName: 'absence refused (completeness demanded)', conjunctRefId: 'c_withoutOntologyAdmitted', modulePath: RULE_MODULE_PATH, find: 'if (misplacedList.length === 0) {', replace: 'if (ruledMemberList.length === 0) { return `rule ${oneRule.ruleName}: absent`; }\n\t\t\t\tif (misplacedList.length === 0) {' },
	{ twinName: 'every kind counts (a layer is taken for the ontology)', conjunctRefId: 'd_onlyTheBaseCounts', modulePath: RULE_MODULE_PATH, find: 'if (memberRow.kind !== vocabulary.SCHEMA_BLOCK_KIND.STANDARD_BASE) {', replace: "if (memberRow.kind === 'relationship') {" },
	{ twinName: 'unparseable base guessed past', conjunctRefId: 'e_unparseableBaseRefused', modulePath: RULE_MODULE_PATH, find: 'if (unparsedList.length) {', replace: 'if (false) {' },
	{ twinName: 'duplicate standardKey check dropped', conjunctRefId: 'f_malformedRulesThrow', modulePath: RULE_MODULE_PATH, find: "return repeatedList.length ? `standardKey(s) ruled twice: ${repeatedList.join(', ')}` : '';", replace: "return '';" },
	{ twinName: 'recipe judged from the last standard', conjunctRefId: 'b_ontologySecondRefused', modulePath: RULE_MODULE_PATH, find: 'position: standardIndex };', replace: 'position: recipe.standards.length - 1 - standardIndex };' },
	{ twinName: 'recipe.js call removed', conjunctRefId: 'h_recipeCallSite', modulePath: RECIPE_MODULE_PATH, find: '[manifestOrderRule.recipeOrderRefusalOf({ recipe })].filter(Boolean)', replace: '[].filter(Boolean)' },
];

// ---- runner ----
const runSequence = (stepList, finalDone) => {
	const runStep = (stepIndex) => {
		if (stepIndex >= stepList.length) {
			finalDone();
			return;
		}
		stepList[stepIndex](() => runStep(stepIndex + 1));
	};
	runStep(0);
};

const refIdList = Object.keys(conjunctJudgeByRefId);
let reportedCount = 0;
harness.section('THE CONJUNCTS — real modules');
runSequence(
	refIdList.map((oneRefId) => (stepDone) =>
		conjunctJudgeByRefId[oneRefId](moduleSetFor([]), (verdict) => {
			reportedCount += 1;
			harness.ok(`${oneRefId} PASS`, verdict.pass, verdict.detail);
			stepDone();
		})),
	() => {
		harness.section('THE TWIN SWEEP — each twin OBSERVED RED under a doubled module (in memory)');
		runSequence(
			TWIN_LIST.map((oneTwin) => (stepDone) =>
				conjunctJudgeByRefId[oneTwin.conjunctRefId](moduleSetFor([oneTwin]), (twinVerdict) => {
					reportedCount += 1;
					harness.ok(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !twinVerdict.pass, twinVerdict.detail);
					stepDone();
				})),
			() => {
				harness.equal('every conjunct and every twin reported (a dropped callback fails here)', reportedCount, refIdList.length + TWIN_LIST.length);
				harness.report();
			},
		);
	},
);
