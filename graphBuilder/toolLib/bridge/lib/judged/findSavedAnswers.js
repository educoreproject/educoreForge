'use strict';

// Looks every question up among the answers that are already paid for. Two subjects can have the same
// question. It is looked up once, and asked once.

const { runAtMost } = require('../../../../frameworkLib/runAtMost');
const { checkAnswer } = require('./checkAnswer');

const findSavedAnswers = ({ stores, askedSubjectList, model, answerForm }, callback) => {
	const questionByPromptHash = new Map(
		askedSubjectList
			.filter(({ question }) => question)
			.map(({ question, subjectEntry }) => [
				question.promptHash,
				{ question, subjectStableId: subjectEntry.stableId },
			]),
	);

	const lookUp = ({ question, subjectStableId }, whenFound) => {
		const { promptHash, rendererVersion } = question;
		stores.getJudgeAnswer({ promptHash, model, rendererVersion }, (err, judgeAnswer) => {
			if (err || !judgeAnswer) {
				whenFound(err, null);
				return;
			}
			checkAnswer({ question, model, judgeAnswer, answerForm }, (fault) =>
				whenFound(fault && `${subjectStableId}: in the saved answer to ${promptHash}, ${fault}`, judgeAnswer),
			);
		});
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
