'use strict';

// The two requests: which card, and how the chosen card relates to the element.

const writeRequest = ({ settings, questionId, state, instructions, criteria }) => ({
	questionId,
	offeredChoiceList: Object.keys(criteria),
	body: {
		state,
		model: settings.identity.wireModel,
		questions: { [questionId]: { type: 'choice', instructions, criteria } },
	},
});

const writeChoiceRequest = ({ settings, question }) =>
	writeRequest({
		settings,
		questionId: 'matchingCandidate',
		state: question.judgeState,
		instructions: question.instruction,
		criteria: { ...question.cardByNumber, NONE: question.noneText },
	});

const writeRelationRequest = ({ settings, question, choice }) =>
	writeRequest({
		settings,
		questionId: 'relationToChosenCandidate',
		state: {
			sourceElement: question.sourceElement,
			chosenCandidate: question.cardByNumber[choice],
		},
		instructions: settings.identity.relationInstructionText,
		criteria: settings.identity.relationDescriptionByPredicate,
	});

module.exports = { writeChoiceRequest, writeRelationRequest };
