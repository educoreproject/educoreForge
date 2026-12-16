'use strict';

// What calls cost. Before a call, each byte of what is sent counts as one token, so the estimate is
// never too low.

const makePricer = ({ settings }) => {
	const { identity, provider } = settings;
	const { dollarsPerMillionInputTokens, dollarsPerMillionOutputTokens } = settings;

	const toDollars = ({ inputTokens, outputTokens }) =>
		(inputTokens * dollarsPerMillionInputTokens + outputTokens * dollarsPerMillionOutputTokens) / 1e6;

	const countBytes = ({ body }) => Buffer.byteLength(JSON.stringify(body), 'utf8');

	const recordCall = ({ inputTokens, outputTokens, outcome }) => ({
		provider,
		model: identity.wireModel,
		inputTokens,
		outputTokens,
		dollars: toDollars({ inputTokens, outputTokens }),
		outcome,
	});

	const recordAnsweredCall = ({ inputTokens, outputTokens }) =>
		recordCall({ inputTokens, outputTokens, outcome: 'answered' });

	// Sent, and nobody knows whether it was charged: the most it could have cost.
	const recordUnknownCall = (request) =>
		recordCall({ inputTokens: countBytes(request), outputTokens: 0, outcome: 'unknown' });

	const mostDollarsFor = (request) => recordUnknownCall(request).dollars;

	return { recordAnsweredCall, recordUnknownCall, mostDollarsFor };
};

module.exports = makePricer;
