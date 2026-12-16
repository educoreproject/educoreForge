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

// A state that the judge sees and the hash doesn't would give two questions one saved answer.
const findFormFault = ({ questionFormName, questionForm }) => {
	const { stateFieldNameList, stateIsHashed, owningDefinitionFieldName } = questionForm;
	const unknownList = stateFieldNameList.filter((fieldName) => !stateFieldWriterByName[fieldName]);
	const knownText = Object.keys(stateFieldWriterByName).join(', ');
	const faultList = [
		...(unknownList.length > 0 ? [`stateFieldNameList has ${unknownList.join(', ')}. There are: ${knownText}`] : []),
		...(typeof stateIsHashed === 'boolean' ? [] : ['stateIsHashed must be true or false']),
		...(stateIsHashed === false && owningDefinitionFieldName
			? ['stateIsHashed is false, but the owning definition is only in the state']
			: []),
	];
	return faultList.length === 0 ? '' : `${moduleName}: ${questionFormName}: ${faultList.join('; ')}`;
};

// --------------------------------------------------
// makeMatchingWording({ questionFormName, wording, questionForm }) -> the two methods of a wording

const makeMatchingWording = ({ questionFormName, wording, questionForm }) => {
	const { rendererVersion, answerFormName, stateIsHashed } = questionForm;
	const formFault = findFormFault({ questionFormName, questionForm });

	const describeQuestion = (request, callback) => {
		callback(formFault, formFault ? undefined : { rendererVersion, answerFormName, purpose: wording.purpose });
	};

	const writeQuestion = ({ subject, candidateList, guidanceList }, callback) => {
		if (formFault) {
			callback(formFault);
			return;
		}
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
