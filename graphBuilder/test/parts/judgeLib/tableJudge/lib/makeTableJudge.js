'use strict';

// A judge for tests. It answers from a small table: an element's name leads to a card's name, how
// strong the match is, and the relation. Whatever isn't in the table gets NONE.

const { createHash } = require('crypto');

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// A call that brought no reply, and may have been paid for.
const lostCall = { provider: 'table', model: 'table', inputTokens: 10, outputTokens: 0, dollars: 0, outcome: 'unknown' };

const makeTableJudge = ({ settings }) => {
	const { dollarsPerQuestion, answerByElementName, losesFirstCall } = settings;
	const tableHash = sha256(JSON.stringify(answerByElementName));
	const judgeKind = `tableJudge:1:cfg-${tableHash.slice(0, 12)}`;

	const describeJudge = (request, callback) => {
		callback('', {
			model: `${judgeKind}#judgeConfig:${tableHash}`,
			judgeKind,
			judgeSettings: {
				judgeTemperaturePolicy: null,
				judgeMaxTokens: null,
				judgeCategoryFloorByCategory: {},
				judgeToolSchemaSha256: tableHash,
			},
			mappingSource: 'bridge-debug',
			answerFormNameList: ['matching'],
			maxConcurrency: 1,
		});
	};

	const estimateCost = (request, callback) => callback('', { mostDollars: dollarsPerQuestion });

	const findAnswer = ({ sourceElement, cardByNumber }) => {
		const answer = answerByElementName[sourceElement.name];
		const choice =
			answer && Object.keys(cardByNumber).find((number) => cardByNumber[number].name === answer.cardName);
		return choice ? { ...answer, choice } : { choice: 'NONE', category: 'none', predicate: 'none' };
	};

	const ask = ({ question }, callback) => {
		const { choice, category, predicate } = findAnswer(question);
		const isNone = choice === 'NONE';
		callback('', {
			judgeAnswer: {
				choice,
				category,
				predicate,
				rationale: `The table says ${choice}.`,
				chosenStableId: isNone ? null : question.stableIdListByNumber[choice][0],
				judgeSummary: {
					judgePickConfidence: 1,
					judgeTopProbability: 1,
					judgeRunnerUpMargin: 1,
					judgeProbabilityByChoice: { [choice]: 1 },
					judgeRelationConfidence: isNone ? null : 1,
					judgeRelationProbabilityByPredicate: isNone ? null : { [predicate]: 1 },
				},
			},
			callList: [
				...(losesFirstCall ? [lostCall] : []),
				{
					provider: 'table',
					model: 'table',
					inputTokens: 10,
					outputTokens: 1,
					dollars: dollarsPerQuestion,
					outcome: 'answered',
				},
			],
		});
	};

	return { describeJudge, estimateCost, ask };
};

module.exports = { makeTableJudge };
