'use strict';

// Asks Voyage for the vectors of one batch of texts.

const providerName = 'voyage';
const requestTimeoutMilliseconds = 60000;
const shownReplyLength = 300;

const parseJson = (text) => {
	try {
		return JSON.parse(text) || {};
	} catch (parseFault) {
		return {};
	}
};

// fetch says only "fetch failed", and why in the cause.
const describeFetchFault = ({ message, cause }) => [message, cause && cause.message].filter(Boolean).join(': ');

// fetch works with promises. setImmediate takes what follows out of its chain, where a fault would be swallowed.
const postToEmbedder = ({ url, apiKey, body }, callback) => {
	fetch(url, {
		method: 'POST',
		headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(requestTimeoutMilliseconds),
	})
		.then((response) => response.text().then((replyText) => ({ statusCode: response.status, replyText })))
		.then(
			(reply) => setImmediate(callback, '', reply),
			(fault) => setImmediate(callback, describeFetchFault(fault))
		);
};

const findReplyFault = ({ vectorList, inputTokens, textCount, dimensions }) => {
	if (!Number.isInteger(inputTokens) || inputTokens < 0) {
		return 'it does not say how many tokens were used';
	}
	if (vectorList.length !== textCount) {
		return `it has ${vectorList.length} vectors for ${textCount} texts`;
	}
	const isRight = (vector) => Array.isArray(vector) && vector.length === dimensions && vector.every(Number.isFinite);
	return vectorList.every(isRight) ? '' : `one of its vectors isn't ${dimensions} numbers`;
};

const toBuffer = (vector) => Buffer.from(Float32Array.from(vector).buffer);

// embed({ textList }, callback) -> { vectorBufferList, outcome, inputTokens }
// With an error, outcome says whether it was paid for all the same: refused if it was, unknown if it may have been, and
// absent if it wasn't.
const makeVoyageEmbedder = ({ embedderSettings, environment, post = postToEmbedder }) => {
	const { url, model, dimensions, apiKeyEnvironmentName } = embedderSettings;

	const embed = ({ textList }, callback) => {
		const apiKey = environment[apiKeyEnvironmentName];
		if (!apiKey) {
			callback(`the environment variable ${apiKeyEnvironmentName} is not set`, {});
			return;
		}
		post({ url, apiKey, body: { input: textList, model, output_dimension: dimensions } }, (err, reply) => {
			if (err) {
				callback(`${url}: ${err}`, { outcome: 'unknown' });
				return;
			}
			const { statusCode, replyText } = reply;
			if (statusCode !== 200) {
				callback(`${url}: status ${statusCode}: ${replyText.slice(0, shownReplyLength)}`, {});
				return;
			}
			const { data, usage } = parseJson(replyText);
			const vectorList = Array.isArray(data) ? data.map((answer) => answer && answer.embedding) : [];
			const inputTokens = usage ? usage.total_tokens : undefined;
			const fault = findReplyFault({ vectorList, inputTokens, textCount: textList.length, dimensions });
			if (fault) {
				const isPriced = Number.isInteger(inputTokens) && inputTokens >= 0;
				callback(`${url}: the answer is refused: ${fault}`, {
					outcome: isPriced ? 'refused' : 'unknown',
					inputTokens: isPriced ? inputTokens : undefined,
					refusedText: replyText.slice(0, shownReplyLength),
				});
				return;
			}
			callback('', { outcome: 'saved', inputTokens, vectorBufferList: vectorList.map(toBuffer) });
		});
	};

	return { embed, providerName };
};

module.exports = { makeVoyageEmbedder };
