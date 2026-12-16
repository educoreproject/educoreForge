'use strict';

// Opens a reply: its answer, what it used, and the first fault in it, or ''.
// The usage is given apart, because a reply with a wrong answer in it was paid for all the same.

const isTokenCount = (count) => Number.isInteger(count) && count >= 0;

const readUsage = ({ usage }) =>
	usage && isTokenCount(usage.input_tokens) && isTokenCount(usage.output_tokens)
		? { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens }
		: null;

const findAnswerFault = ({ answer, offeredChoiceList }) => {
	if (!answer || answer.type !== 'choice') {
		return 'it has no choice in it';
	}
	if (!offeredChoiceList.includes(`${answer.choice}`)) {
		return `'${answer.choice}' was not offered`;
	}
	if (!Number.isFinite(answer.confidence)) {
		return 'its confidence is not a number';
	}
	const probabilityByChoice = answer.probabilities || {};
	const namedChoiceText = Object.keys(probabilityByChoice).sort().join(', ');
	const offeredChoiceText = [...offeredChoiceList].sort().join(', ');
	if (namedChoiceText !== offeredChoiceText) {
		return `its probabilities name ${namedChoiceText || 'nothing'}, and ${offeredChoiceText} were offered`;
	}
	if (!Object.values(probabilityByChoice).every(Number.isFinite)) {
		return 'one of its probabilities is not a number';
	}
	return '';
};

const openReply = ({ request, reply }) => {
	const { questionId, offeredChoiceList } = request;
	const replyBody = reply.replyBody || {};
	const usage = readUsage(replyBody);
	const answer = (replyBody.answers || {})[questionId];
	const usageFault = usage ? '' : 'it does not say how many tokens were used';
	return { fault: findAnswerFault({ answer, offeredChoiceList }) || usageFault, usage, answer };
};

module.exports = { openReply };
