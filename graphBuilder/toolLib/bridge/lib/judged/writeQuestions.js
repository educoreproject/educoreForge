'use strict';

// Writes the question for every subject that has a candidate, and refuses one that holds its answer.
// Gives { askedSubjectList }: each subject with its candidates and its question, or null for none.

const { runAtMost } = require('../../../../frameworkLib/runAtMost');
const { makeAnswerFinder } = require('./findHiddenAnswer');

const writeQuestions = (
	{
		callPlugin,
		pairing,
		forbiddenPatternList,
		subjectList,
		candidateListByStableId,
		subjectDescriptionList,
		cardDescriptionByStableId,
	},
	callback,
) => {
	const { questionFormName, guidanceList, hiddenNameList } = pairing;
	const { findHiddenAnswer } = makeAnswerFinder({ hiddenNameList, forbiddenPatternList });

	const writeOne = ({ subjectEntry, subject }, whenWritten) => {
		const candidateStableIdList = candidateListByStableId[subjectEntry.stableId];
		if (candidateStableIdList.length === 0) {
			whenWritten('', { subjectEntry, candidateStableIdList, question: null });
			return;
		}
		const candidateList = candidateStableIdList.map((stableId) => cardDescriptionByStableId.get(stableId));
		const request = { subject, candidateList, guidanceList };
		const call = { pluginKind: 'question', pluginName: questionFormName, methodName: 'writeQuestion', request };
		callPlugin(call, (err, result) => {
			if (err) {
				whenWritten(`${subject.stableId}: ${err}`);
				return;
			}
			const { question } = result;
			const fault = findHiddenAnswer({ subject, candidateList, question });
			whenWritten(fault, { subjectEntry, candidateStableIdList, question });
		});
	};

	const itemList = subjectList.map((subjectEntry, index) => ({
		subjectEntry,
		subject: subjectDescriptionList[index],
	}));
	runAtMost({ limit: 1, itemList, worker: writeOne }, (err, askedSubjectList) =>
		callback(err, { askedSubjectList }),
	);
};

module.exports = { writeQuestions };
