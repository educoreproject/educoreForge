'use strict';

// A wording of the question "which of these cards means the same as this element?", made from facts:
//
//     wording        every word of the text
//     questionForm   the wording's version, its answer form, and what the judge is shown beside the cards
//
// Every character counts: the hash of the question is the address of a paid answer.

const writeFieldLineList = require('./writeFieldLineList');
const toFieldObject = require('./toFieldObject');
const numberCards = require('./numberCards');
const hashQuestion = require('./hashQuestion');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// --------------------------------------------------
// THE TEXT

const writeSystemPrompt = ({ wording, guidanceList }) => {
	if (guidanceList.length === 0) {
		return wording.systemPrompt;
	}
	return [
		wording.systemPrompt,
		wording.guidanceHeading,
		...guidanceList.map((guidance) => `${wording.guidanceLinePrefix}${guidance}`),
	].join('\n');
};

const writeUserPrompt = ({ wording, subject, numberedCardList }) => {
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

// --------------------------------------------------
// WHAT A JUDGE IS SHOWN BESIDE THE CARDS
// This is for a judge that takes fields and not a text. The element's own fields may be joined by the
// definition of the construct it belongs to.

const stateFieldWriterByName = {
	matchingInstructions: ({ systemPrompt }) => systemPrompt,
	sourceElement: ({ sourceElement, owningDefinition, owningDefinitionFieldName }) =>
		owningDefinitionFieldName && owningDefinition !== null
			? { ...sourceElement, [owningDefinitionFieldName]: owningDefinition }
			: sourceElement,
};

const writeJudgeState = ({ questionForm, ...parts }) =>
	Object.fromEntries(
		questionForm.stateFieldNameList.map((fieldName) => [
			fieldName,
			stateFieldWriterByName[fieldName]({ ...parts, ...questionForm }),
		]),
	);

const findFormFault = ({ stateFieldNameList }) => {
	const unknownList = stateFieldNameList.filter((fieldName) => !stateFieldWriterByName[fieldName]);
	return unknownList.length === 0
		? ''
		: `${moduleName}: stateFieldNameList has ${unknownList.join(', ')}. There are: ${Object.keys(stateFieldWriterByName).join(', ')}`;
};

// --------------------------------------------------
// makeMatchingWording({ questionFormName, wording, questionForm }) -> the two methods of a wording

const makeMatchingWording = ({ questionFormName, wording, questionForm }) => {
	const { rendererVersion, answerFormName, stateIsHashed } = questionForm;

	const describeQuestion = (request, callback) => {
		const fault = findFormFault(questionForm);
		callback(fault, fault ? undefined : { rendererVersion, answerFormName, purpose: wording.purpose });
	};

	const writeQuestion = ({ subject, candidateList, guidanceList }, callback) => {
		const cards = numberCards({ candidateList, indent: wording.candidateFieldIndent });
		const { numberedCardList, cardByNumber, stableIdListByNumber } = cards;
		const systemPrompt = writeSystemPrompt({ wording, guidanceList });
		const userPrompt = writeUserPrompt({ wording, subject, numberedCardList });
		const sourceElement = toFieldObject(subject.fieldList);
		const { owningDefinition } = subject;
		const judgeState = writeJudgeState({ questionForm, systemPrompt, sourceElement, owningDefinition });
		const { choiceInstruction, noneText } = wording;

		callback('', {
			question: {
				questionFormName,
				rendererVersion,
				promptHash: hashQuestion({
					rendererVersion,
					partList: [
						systemPrompt,
						userPrompt,
						choiceInstruction,
						noneText,
						// false is right only where the two prompts already say all that the state does
						...(stateIsHashed ? [judgeState] : []),
					],
				}),
				systemPrompt,
				userPrompt,
				instruction: choiceInstruction,
				noneText,
				judgeState,
				sourceElement,
				owningDefinition,
				cardByNumber,
				stableIdListByNumber,
			},
		});
	};

	return { describeQuestion, writeQuestion };
};

module.exports = makeMatchingWording;
