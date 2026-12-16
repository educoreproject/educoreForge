'use strict';

// Sends one request and gives its checked reply, trying again after a fault that may pass.
// Every call that was or may have been charged is added to callList, whatever comes of it.

const { openReply } = require('./openReply');

const waitSecondsByAttempt = { 1: 1, 2: 4 };
const longestWaitSeconds = 60;

const chooseWaitMilliseconds = ({ attempt, retryAfter }) => {
	const askedSeconds = Number(retryAfter);
	const seconds = askedSeconds > 0 ? askedSeconds : waitSecondsByAttempt[attempt] || longestWaitSeconds;
	return Math.min(seconds, longestWaitSeconds) * 1000;
};

const makeAskJev = ({ connection, pricer, postJson, waitMilliseconds, environment }) => {
	const { apiKeyEnvironmentVariableName, maxAttempts, retryStatusCodeList } = connection;

	const readAnswer = ({ request, reply, callList }, callback) => {
		const { questionId } = request;
		const { fault, usage, answer } = openReply({ request, reply });
		callList.push(usage ? pricer.recordAnsweredCall(usage) : pricer.recordUnknownCall(request));
		if (fault) {
			callback(`the reply to ${questionId} is refused: ${fault}`);
			return;
		}
		callback('', { ...answer, choice: `${answer.choice}` });
	};

	const askJev = ({ request, callList }, callback) => {
		const apiKey = environment[apiKeyEnvironmentVariableName];
		if (!apiKey) {
			callback(`the environment variable ${apiKeyEnvironmentVariableName} is not set`);
			return;
		}

		const tryOnce = (attempt) => {
			postJson({ connection, apiKey, body: request.body }, (err, reply) => {
				if (err && reply.mayHaveBeenCharged) {
					callList.push(pricer.recordUnknownCall(request));
				}
				if (!err && reply.statusCode === 200) {
					readAnswer({ request, reply, callList }, callback);
					return;
				}

				const fault = err || `status ${reply.statusCode}: ${reply.replyText.slice(0, 300)}`;
				const mayPass = err || retryStatusCodeList.includes(reply.statusCode);
				if (mayPass && attempt < maxAttempts) {
					waitMilliseconds(chooseWaitMilliseconds({ attempt, retryAfter: reply.retryAfter }), () =>
						tryOnce(attempt + 1),
					);
					return;
				}
				callback(`${request.questionId} failed after ${attempt} tries: ${fault}`);
			});
		};

		tryOnce(1);
	};

	return { askJev };
};

module.exports = makeAskJev;
