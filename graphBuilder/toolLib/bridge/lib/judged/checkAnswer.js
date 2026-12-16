'use strict';

// Is this a right answer to this question? Asked of every answer, bought now or found among the saved.

const judgeAnswerValidator = require('../../../../frameworkLib/validators/judgeAnswer/judgeAnswer');
const { describeProblems } = require('../../../../frameworkLib/validators/lib/problemList');

const checkAnswer = ({ question, model, judgeAnswer, answerForm }, callback) => {
	const { promptHash, rendererVersion, stableIdListByNumber } = question;
	const address = { promptHash, model, rendererVersion };
	judgeAnswerValidator.validate({ address, judgeAnswer, answerForm }, (err, result) => {
		if (err) {
			callback(err);
			return;
		}
		const { problemList } = result;
		if (problemList.length > 0) {
			callback(`the judge's answer is wrong: ${describeProblems({ problemList })}`);
			return;
		}
		const { choice } = judgeAnswer;
		const isOffered = choice === 'NONE' || stableIdListByNumber[choice] !== undefined;
		callback(isOffered ? '' : `the judge chose ${choice}, which was not offered`);
	});
};

module.exports = { checkAnswer };
