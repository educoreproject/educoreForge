'use strict';

// Looks every question up among the answers that are already paid for. Two subjects can have the same
// question. It is looked up once, and asked once.

const { runAtMost } = require('../../../../frameworkLib/runAtMost');

const findSavedAnswers = ({ stores, askedSubjectList, model }, callback) => {
	const questionByPromptHash = new Map(
		askedSubjectList
			.filter(({ question }) => question)
			.map(({ question, subjectEntry }) => [
				question.promptHash,
				{ question, subjectStableId: subjectEntry.stableId },
			]),
	);

	const lookUp = ({ question }, whenFound) => {
		const { promptHash, rendererVersion } = question;
		stores.getJudgeAnswer({ promptHash, model, rendererVersion }, whenFound);
	};

	const itemList = [...questionByPromptHash.values()];
	runAtMost({ limit: 1, itemList, worker: lookUp }, (err, answerList) => {
		const isSaved = (item, index) => answerList[index];
		callback(err, {
			answerByPromptHash: new Map(
				itemList
					.map(({ question }, index) => [question.promptHash, answerList[index]])
					.filter(([, judgeAnswer]) => judgeAnswer),
			),
			missingQuestionList: itemList.filter((item, index) => !isSaved(item, index)),
		});
	});
};

module.exports = { findSavedAnswers };
