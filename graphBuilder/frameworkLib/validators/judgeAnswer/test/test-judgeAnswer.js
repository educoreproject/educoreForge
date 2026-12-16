'use strict';

const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');
const { checkDamages, checkEveryRuleIsTried, findRuleNames } = require('../../test/damageChecks');
const { validate, validateAddress } = require('../judgeAnswer');

// A form as the questions have them, with few fields.
const answerForm = {
	fieldList: [
		{ fieldName: 'choice', valueType: 'string', required: true },
		{ fieldName: 'category', valueType: 'string', required: true },
		{ fieldName: 'predicate', valueType: 'string', required: true },
		{ fieldName: 'chosenStableId', valueType: 'stringOrNull', required: true },
		{ fieldName: 'scores', valueType: 'object', required: true },
	],
	ruleList: [
		{ ruleName: 'noneMeansNone', settings: {}, failureMessage: 'All say none, or none does.' },
		{
			ruleName: 'numbersAreInRange',
			settings: {
				rangeList: [
					{ place: 'scores.confidence', smallest: 0, largest: 1 },
					{ place: 'scores.byChoice', smallest: 0, largest: 1 },
					{ place: 'scores.byPredicate', smallest: 0, largest: 1 },
				],
			},
			failureMessage: 'A number is out of range.',
		},
		{
			ruleName: 'probabilitiesAddUpToOne',
			settings: { placeList: ['scores.byChoice', 'scores.byPredicate'], largestDifference: 0.05 },
			failureMessage: 'They must add up to 1.',
		},
		{ ruleName: 'noUnknownField', settings: {}, failureMessage: 'not known' },
	],
};

const address = { promptHash: 'ab'.repeat(32), model: `m#judgeConfig:${'cd'.repeat(32)}`, rendererVersion: 'r' };
const scores = { confidence: 1, byChoice: { 1: 0, 2: 0.99, NONE: 0 }, byPredicate: { exactMatch: 0.6, closeMatch: 0.4 } };
const rightAnswer = { choice: '2', category: 'strong', predicate: 'exactMatch', chosenStableId: 'ant:root', scores };
const noAnswer = { choice: 'NONE', category: 'none', predicate: 'none', chosenStableId: null, scores: { ...scores, byPredicate: null } };

const requestWith = (judgeAnswer) => ({ address, answerForm, judgeAnswer });

const withScores = (changes) => requestWith({ ...rightAnswer, scores: { ...scores, ...changes } });
const addUp = 'probabilitiesAddUpToOne';

const damageList = [
	{ ruleName: 'numbersAreInRange', what: 'a confidence of 7', request: withScores({ confidence: 7 }) },
	{ ruleName: 'numbersAreInRange', what: 'below 0', request: withScores({ confidence: -0.01 }) },
	{ ruleName: 'numbersAreInRange', what: 'one of many', request: withScores({ byChoice: { 1: -0.5, 2: 1.5 } }) },
	{ ruleName: addUp, what: 'each is 1', request: withScores({ byChoice: { 1: 1, 2: 1, NONE: 1 } }) },
	{ ruleName: addUp, what: 'too little', request: withScores({ byPredicate: { exactMatch: 0.9 } }) },
	{ ruleName: addUp, what: 'there are none', request: withScores({ byChoice: {} }) },
	{ ruleName: 'noneMeansNone', what: 'a card for none', request: requestWith({ ...noAnswer, chosenStableId: 'ant:root' }) },
	{ ruleName: 'noneMeansNone', what: 'no card', request: requestWith({ ...rightAnswer, chosenStableId: null }) },
	{ ruleName: 'noneMeansNone', what: 'no category', request: requestWith({ ...rightAnswer, category: 'none' }) },
	{ ruleName: 'noneMeansNone', what: 'no predicate', request: requestWith({ ...rightAnswer, predicate: 'none' }) },
	{ ruleName: 'noUnknownField', request: requestWith({ ...rightAnswer, mood: 'good' }) },
	{ ruleName: 'required', request: { ...requestWith(rightAnswer), address: { ...address, model: undefined } } },
];

checkDamages({ validate, rightRequest: requestWith(rightAnswer), damageList });
checkEveryRuleIsTried({ ruleList: answerForm.ruleList, damageList });
checkEqual('none of the cards', findRuleNames({ validate, request: requestWith(noAnswer) }), []);

checkEqual(
	'a judge that has no numbers',
	findRuleNames({ validate, request: requestWith({ ...rightAnswer, scores: {} }) }),
	[],
);

checkEqual('an address', findRuleNames({ validate: validateAddress, request: { address } }), []);
const otherModel = { address: { ...address, model: 'm' } };
checkEqual('a model without its settings', findRuleNames({ validate: validateAddress, request: otherModel }), ['pattern']);

const formWithUnknownRule = { ...answerForm, ruleList: [{ ruleName: 'nobodyWroteThis', settings: {}, failureMessage: '' }] };
validate({ ...requestWith(rightAnswer), answerForm: formWithUnknownRule }, (err) =>
	checkIncludes('a form with a rule that has no module', err, 'nobodyWroteThis'),
);

finish();
