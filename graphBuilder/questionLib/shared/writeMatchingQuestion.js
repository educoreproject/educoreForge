'use strict';

// Writes the question "which of these cards means the same as this element?".
// Every wording that asks it shares this text and differs in one row of questionFormTable.
//
// Every character counts: the hash of the text is the address of a paid answer.

const { createHash } = require('crypto');

const wording = require('./matchingQuestion.wording.json');
const { writeFieldLineList, numberCards } = require('./numberCards');

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

const writeSystemPrompt = ({ guidanceList }) => {
	if (guidanceList.length === 0) {
		return wording.systemPrompt;
	}
	return [
		wording.systemPrompt,
		wording.guidanceHeading,
		...guidanceList.map((guidance) => `${wording.guidanceLinePrefix}${guidance}`),
	].join('\n');
};

const writeUserPrompt = ({ subject, numberedCardList }) => {
	const cardLineList = numberedCardList.flatMap(({ number, fieldLineList }) => [
		wording.candidateNumberLineTemplate.replace('{number}', number),
		...fieldLineList,
	]);
	const numberList = numberedCardList.map(({ number }) => number).join(', ');

	return [
		...wording.subjectHeadingLineList,
		...writeFieldLineList({ fieldList: subject.fieldList, indent: wording.subjectFieldIndent }),
		...wording.candidateListHeadingLineList,
		wording.candidateCountLineTemplate.replace('{count}', numberedCardList.length),
		...cardLineList,
		wording.answerLineTemplate.replace('{numberList}', numberList),
	].join('\n');
};

const toFieldObject = (fieldList) =>
	Object.fromEntries(fieldList.map(({ fieldName, value }) => [fieldName, value]));

const hashQuestion = ({ questionForm, systemPrompt, userPrompt, sourceElement, owningDefinition }) => {
	const partList = [
		questionForm.rendererVersion,
		systemPrompt,
		userPrompt,
		wording.choiceInstruction,
		wording.noneText,
	];
	if (questionForm.stateIsHashed) {
		const statedElement =
			owningDefinition === null
				? sourceElement
				: { ...sourceElement, [questionForm.owningDefinitionFieldName]: owningDefinition };
		partList.push(JSON.stringify({ sourceElement: statedElement }));
	}
	return sha256(partList.join('\n'));
};

const writeMatchingQuestion = ({ questionFormName, subject, candidateList, guidanceList }) => {
	const questionForm = wording.questionFormTable[questionFormName];
	const numberedCardList = numberCards({ candidateList, indent: wording.candidateFieldIndent });
	const systemPrompt = writeSystemPrompt({ guidanceList });
	const userPrompt = writeUserPrompt({ subject, numberedCardList });
	const sourceElement = toFieldObject(subject.fieldList);
	const owningDefinition = subject.owningDefinition;

	return {
		questionFormName,
		rendererVersion: questionForm.rendererVersion,
		promptHash: hashQuestion({
			questionForm,
			systemPrompt,
			userPrompt,
			sourceElement,
			owningDefinition,
		}),
		systemPrompt,
		userPrompt,
		instruction: wording.choiceInstruction,
		noneText: wording.noneText,
		sourceElement,
		owningDefinition,
		cardByNumber: Object.fromEntries(
			numberedCardList.map(({ number, fieldList }) => [number, toFieldObject(fieldList)]),
		),
		stableIdListByNumber: Object.fromEntries(
			numberedCardList.map(({ number, stableIdList }) => [number, stableIdList]),
		),
	};
};

module.exports = writeMatchingQuestion;
