'use strict';

// The judge, with a stand-in for the network that replies from a list.

const settings = require('../settings.json');
const { makeJudge } = require('../lib/makeJudge');
const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');

// --------------------------------------------------
// THE STAND-IN

const makeTestJudge = (replyList) => {
	const sentList = [];
	const waitList = [];
	const judge = makeJudge({
		settings,
		environment: { [settings.connection.apiKeyEnvironmentVariableName]: 'not a real one' },
		postJson: ({ body }, callback) => {
			sentList.push(body);
			const { err, ...reply } = replyList[sentList.length - 1];
			callback(err || '', { replyText: 'as typed', ...reply });
		},
		waitMilliseconds: (milliseconds, callback) => {
			waitList.push(milliseconds);
			callback();
		},
	});
	return { judge, sentList, waitList };
};

const replyWith = ({ questionId, choice, confidence, probabilities }) => ({
	statusCode: 200,
	replyBody: {
		answers: { [questionId]: { type: 'choice', choice, confidence, probabilities } },
		usage: { input_tokens: 1000, output_tokens: 10 },
	},
});

const question = {
	questionFormName: 'matchingInstructionsState',
	systemPrompt: 'Choose well.',
	instruction: 'Which one?',
	noneText: 'None of them.',
	judgeState: { matchingInstructions: 'Choose well.', sourceElement: { name: 'birthday' } },
	sourceElement: { name: 'birthday' },
	owningDefinition: 'A human being.',
	cardByNumber: { 1: { name: 'Death Date' }, 2: { name: 'Birth Date' } },
	stableIdListByNumber: { 1: ['card:a'], 2: ['card:b', 'card:z'] },
};
const pickReply = replyWith({
	questionId: 'matchingCandidate',
	choice: '2',
	confidence: 0.75,
	probabilities: { 1: 0.1875, 2: 0.75, NONE: 0.0625 },
});
const relationReply = replyWith({
	questionId: 'relationToChosenCandidate',
	choice: 'closeMatch',
	confidence: 0.5,
	probabilities: { exactMatch: 0.25, closeMatch: 0.5, broadMatch: 0.2, narrowMatch: 0.05 },
});

// --------------------------------------------------
// WHO IT IS: the four addresses of the stored answers

const typedModelList = [
	['matchingInstructionsState', 'CEDS candidate', 'jev:jev-1.13.0:data:cfg-cf8d41f82791#judgeConfig:c23d3d9537ac146cde9cf30ab16e2709bfe776b2c3c97b943205373e911443a6'],
	['owningConstructDefinitionState', 'CTDL candidate', 'jev:jev-1.13.0:data:cfg-03f64470322c#judgeConfig:d44d7aa531659b81ca08e7ac5b1281d9e9513df8af948edd5ba513eb69cfde64'],
	['matchingInstructionsState', 'CTDL candidate', 'jev:jev-1.13.0:data:cfg-cf8d41f82791#judgeConfig:d44d7aa531659b81ca08e7ac5b1281d9e9513df8af948edd5ba513eb69cfde64'],
	['owningConstructDefinitionState', 'CEDS candidate', 'jev:jev-1.13.0:data:cfg-03f64470322c#judgeConfig:c23d3d9537ac146cde9cf30ab16e2709bfe776b2c3c97b943205373e911443a6'],
];
typedModelList.forEach(([questionFormName, candidateNoun, typedModel]) => {
	makeTestJudge([]).judge.describeJudge({ questionFormName, candidateNoun }, (err, description) => {
		checkEqual(`${questionFormName}, ${candidateNoun}`, description.model, typedModel);
		checkEqual('what its links say', description.mappingSource, 'bridge-jev');
	});
});

// --------------------------------------------------
// A CARD IS CHOSEN

const typedRationale =
	'jev:jev-1.13.0:data:cfg-cf8d41f82791 chose "Birth Date" with probability 0.75 and confidence 0.75. ' +
	'Next: "Death Date" (0.1875), NONE (0.0625). Jev reports probabilities, not reasons; this rationale is ' +
	'written by jevJudgeClient from those numbers. Relation: closeMatch with probability 0.5 and confidence ' +
	'0.5. Next: exactMatch (0.25), broadMatch (0.2).';

const chosen = makeTestJudge([pickReply, relationReply]);
chosen.judge.ask({ question }, (err, { judgeAnswer, callList }) => {
	checkEqual('no error', err, '');
	checkEqual('the answer', judgeAnswer, {
		choice: '2',
		category: 'moderate',
		rationale: typedRationale,
		chosenStableId: 'card:b',
		judgeSummary: {
			judgePickConfidence: 0.75,
			judgeTopProbability: 0.75,
			judgeRunnerUpMargin: 0.5625,
			judgeProbabilityByChoice: { 1: 0.1875, 2: 0.75, NONE: 0.0625 },
			judgeRelationConfidence: 0.5,
			judgeRelationProbabilityByPredicate: {
				exactMatch: 0.25,
				closeMatch: 0.5,
				broadMatch: 0.2,
				narrowMatch: 0.05,
			},
		},
		predicate: 'closeMatch',
	});
	checkEqual('two calls', callList.length, 2);
	checkEqual('a call', callList[0], {
		provider: 'jev',
		model: 'jev-1.13.0',
		inputTokens: 1000,
		outputTokens: 10,
		dollars: 0.000042,
		outcome: 'answered',
	});
	checkEqual('the first request', chosen.sentList[0], {
		state: { matchingInstructions: 'Choose well.', sourceElement: { name: 'birthday' } },
		model: 'jev-1.13.0',
		questions: {
			matchingCandidate: {
				type: 'choice',
				instructions: 'Which one?',
				criteria: { 1: { name: 'Death Date' }, 2: { name: 'Birth Date' }, NONE: 'None of them.' },
			},
		},
	});
	checkEqual('the second request', chosen.sentList[1].state, {
		sourceElement: { name: 'birthday' },
		chosenCandidate: { name: 'Birth Date' },
	});
});

const judgeState = { sourceElement: { name: 'birthday', owner: 'A human being.' }, mood: 'good' };
const otherWording = makeTestJudge([pickReply, relationReply]);
otherWording.judge.ask({ question: { ...question, questionFormName: 'anyOther', judgeState } }, () => {
	checkEqual('a wording it never saw says what it is shown', otherWording.sentList[0].state, judgeState);
	checkEqual('and not in the second request', otherWording.sentList[1].state.sourceElement, { name: 'birthday' });
});

// --------------------------------------------------
// NONE

const noneReply = replyWith({
	questionId: 'matchingCandidate',
	choice: 'NONE',
	confidence: 0.9,
	probabilities: { 1: 0.05, 2: 0.15, NONE: 0.8 },
});
const abstained = makeTestJudge([noneReply]);
abstained.judge.ask({ question }, (err, { judgeAnswer, callList }) => {
	const { choice, category, chosenStableId, predicate } = judgeAnswer;
	checkEqual('NONE', { choice, category, chosenStableId, predicate }, {
		choice: 'NONE',
		category: 'none',
		chosenStableId: null,
		predicate: 'none',
	});
	checkEqual('one call', callList.length, 1);
	checkTrue('no relation in the reason', !judgeAnswer.rationale.includes('Relation'));
});

// --------------------------------------------------
// FAULTS

const busy = { statusCode: 503 };
const retried = makeTestJudge([busy, { ...busy, retryAfter: '7' }, noneReply]);
retried.judge.ask({ question }, (err, { callList }) => {
	checkEqual('it tried again', err, '');
	checkEqual('a refused call costs nothing', callList.length, 1);
	checkEqual('it waited', retried.waitList, [1000, 7000]);
});

const brokenLater = makeTestJudge([pickReply, { statusCode: 400 }]);
brokenLater.judge.ask({ question }, (err, { callList }) => {
	checkIncludes('the second call fails', err, 'relationToChosenCandidate failed after 1 tries');
	checkEqual('the first is recorded', callList.length, 1);
});

const strangeReply = replyWith({
	questionId: 'matchingCandidate',
	choice: '9',
	confidence: 0.9,
	probabilities: { 9: 1 },
});
makeTestJudge([strangeReply]).judge.ask({ question }, (err, { callList }) => {
	checkIncludes('a choice that was not offered', err, "'9' was not offered");
	checkEqual('it was paid for', callList.length, 1);
});

// A saved answer stays for good, so numbers that make no sense are refused.
const refuseNumbers = ({ what, confidence, probabilities, part }) =>
	makeTestJudge([replyWith({ questionId: 'matchingCandidate', choice: '2', confidence, probabilities })]).judge.ask(
		{ question },
		(err) => checkIncludes(what, err, part),
	);
const rightShares = { 1: 0.1875, 2: 0.75, NONE: 0.0625 };
refuseNumbers({ what: 'a confidence of 7', confidence: 7, probabilities: rightShares, part: 'its confidence is 7' });
refuseNumbers({
	what: 'a probability below 0',
	confidence: 1,
	probabilities: { 1: -0.5, 2: 1, NONE: 0.5 },
	part: 'one of its probabilities',
});
refuseNumbers({
	what: 'every probability is 1',
	confidence: 1,
	probabilities: { 1: 1, 2: 1, NONE: 1 },
	part: 'do not add up to 1',
});

const timeout = { err: 'no reply', mayHaveBeenCharged: true };
const lost = makeTestJudge([timeout, timeout, timeout]);
lost.judge.ask({ question }, (err, { callList }) => {
	checkEqual('three that may have been charged', callList.map(({ outcome }) => outcome), [
		'unknown',
		'unknown',
		'unknown',
	]);
	const lostDollars = callList.reduce((sum, { dollars }) => sum + dollars, 0);
	lost.judge.estimateCost({ question }, (costErr, { mostDollars }) =>
		checkTrue('the estimate covers them', mostDollars >= lostDollars && lostDollars > 0),
	);
});

finish();
