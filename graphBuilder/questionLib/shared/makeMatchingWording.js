'use strict';

// The two methods of a wording, for any row of questionFormTable.

const wording = require('./matchingQuestion.wording.json');
const writeMatchingQuestion = require('./writeMatchingQuestion');

const makeMatchingWording = ({ questionFormName }) => {
	const describeQuestion = (request, callback) => {
		callback('', {
			rendererVersion: wording.questionFormTable[questionFormName].rendererVersion,
			answerFormName: 'matching',
			purpose: wording.purpose,
		});
	};

	const writeQuestion = ({ subject, candidateList, guidanceList }, callback) => {
		callback('', {
			question: writeMatchingQuestion({ questionFormName, subject, candidateList, guidanceList }),
		});
	};

	return { describeQuestion, writeQuestion };
};

module.exports = makeMatchingWording;
