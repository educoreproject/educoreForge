'use strict';

// Opens a reply: its answer, what it used, and the first fault in it, or ''.
// The usage is given apart, because a reply with a wrong answer in it was paid for all the same.

const isTokenCount = (count) => Number.isInteger(count) && count >= 0;

const readUsage = ({ usage }) =>
	usage && isTokenCount(usage.input_tokens) && isTokenCount(usage.output_tokens)
		? { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens }
		: null;

const isShare = (number) => Number.isFinite(number) && number >= 0 && number <= 1;

// Jev rounds each probability to two places, so a sum is seldom exactly 1. Of 59,902 saved answers
// none is off by more than 0.01.
const mostOffOne = 0.02;
const addsUpToOne = (shareList) => Math.abs(shareList.reduce((sum, share) => sum + share, 0) - 1) <= mostOffOne;

const findAnswerFault = ({ answer, offeredChoiceList }) => {
	if (!answer || answer.type !== 'choice') {
		return 'it has no choice in it';
	}
	if (!offeredChoiceList.includes(`${answer.choice}`)) {
		return `'${answer.choice}' was not offered`;
	}
	if (!isShare(answer.confidence)) {
		return `its confidence is ${answer.confidence}, not a number from 0 to 1`;
	}
	const probabilityByChoice = answer.probabilities || {};
	const namedChoiceText = Object.keys(probabilityByChoice).sort().join(', ');
	const offeredChoiceText = [...offeredChoiceList].sort().join(', ');
	if (namedChoiceText !== offeredChoiceText) {
		return `its probabilities name ${namedChoiceText || 'nothing'}, and ${offeredChoiceText} were offered`;
	}
	const probabilityList = Object.values(probabilityByChoice);
	if (!probabilityList.every(isShare)) {
		return 'one of its probabilities is not a number from 0 to 1';
	}
	if (!addsUpToOne(probabilityList)) {
		return 'its probabilities do not add up to 1';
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
