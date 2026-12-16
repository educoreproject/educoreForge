'use strict';

// A question that holds its own answer is worthless. This looks for a field that must stay hidden,
// and for one of the target's own IDs, and says which it found, or ''.

const makeAnswerFinder = ({ hiddenNameList, forbiddenPatternList }) => {
	const forbiddenList = forbiddenPatternList.map((forbiddenPattern) => ({
		forbiddenPattern,
		wholeWord: new RegExp(`(?<![A-Za-z0-9])(?:${forbiddenPattern})(?![A-Za-z0-9])`, 'i'),
	}));

	const findHiddenAnswer = ({ subject, candidateList, question }) => {
		const shownNameList = [subject, ...candidateList].flatMap(({ fieldList }) =>
			fieldList.map(({ fieldName }) => fieldName),
		);
		const hiddenName = hiddenNameList.find((fieldName) => shownNameList.includes(fieldName));
		if (hiddenName) {
			return `${subject.stableId}: the question shows ${hiddenName}, which must stay hidden`;
		}

		const textByPartName = {
			systemPrompt: question.systemPrompt,
			userPrompt: question.userPrompt,
			owningDefinition: question.owningDefinition || '',
			judgeState: JSON.stringify(question.judgeState),
		};
		const faultList = forbiddenList.flatMap(({ forbiddenPattern, wholeWord }) =>
			Object.entries(textByPartName)
				.map(([partName, text]) => ({ partName, found: text.match(wholeWord) }))
				.filter(({ found }) => found)
				.map(
					({ partName, found }) =>
						`${subject.stableId}: the ${partName} holds ${found[0]}, one of the target's IDs (${forbiddenPattern})`,
				),
		);
		return faultList[0] || '';
	};

	return { findHiddenAnswer };
};

module.exports = { makeAnswerFinder };
