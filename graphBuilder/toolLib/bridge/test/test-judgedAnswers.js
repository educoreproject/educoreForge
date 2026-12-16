'use strict';

// What an answer means: it must choose a number that was offered, and the number leads to the card.

const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const answerForm = require('../../../questionLib/answerForms/matching.json');
const { checkAnswer } = require('../lib/judged/checkAnswer');
const { makeJudgedRecord } = require('../lib/judged/makeJudgedRecord');

// Cards b and c look the same, so they share number 2.
const question = {
	promptHash: 'ab'.repeat(32),
	rendererVersion: 'wording-v1',
	stableIdListByNumber: { 1: ['card:a'], 2: ['card:b', 'card:c'] },
};
const makeAnswer = (choice) => ({
	choice,
	category: 'strong',
	predicate: 'exactMatch',
	rationale: 'It says so.',
	chosenStableId: 'card:old',
	judgeSummary: {
		judgePickConfidence: 1,
		judgeTopProbability: 1,
		judgeRunnerUpMargin: 1,
		judgeProbabilityByChoice: { [choice]: 1 },
		judgeRelationConfidence: 1,
		judgeRelationProbabilityByPredicate: { exactMatch: 1 },
	},
});

const findFault = (choice) => {
	let fault;
	const model = `m#judgeConfig:${'12'.repeat(32)}`;
	checkAnswer({ question, model, judgeAnswer: makeAnswer(choice), answerForm }, (err) => {
		fault = err;
	});
	return fault;
};
checkEqual('a number that was offered', findFault('2'), '');
checkIncludes('a number that was not', findFault('3'), 'the judge chose 3, which was not offered');

const { objectStableId, cardCollapseList } = makeJudgedRecord({
	subjectEntry: { stableId: 'element' },
	candidateStableIdList: ['card:a', 'card:b', 'card:c'],
	question,
	judgeAnswer: makeAnswer('2'),
	judgeKind: 'm',
	mappingMethod: 'x',
	pairing: { subjectLabel: 'Toy' },
});
checkEqual('the first card of the number, not the ID in the answer', objectStableId, 'card:b');
checkEqual('the cards that share it', cardCollapseList, [{ shownStableId: 'card:b', stableIdList: ['card:b', 'card:c'] }]);

finish();
