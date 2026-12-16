'use strict';

// One HTTPS post. The result always says what is known:
// { statusCode, replyBody, replyText, retryAfter }, or with an error { mayHaveBeenCharged }.

const https = require('https');

const parseJson = (text) => {
	try {
		return JSON.parse(text);
	} catch (parseFault) {
		return null;
	}
};

const postJson = ({ connection, apiKey, body }, callback) => {
	const { endpointHostName, endpointPath, requestTimeoutMs } = connection;
	const bodyBuffer = Buffer.from(JSON.stringify(body), 'utf8');
	let wasSent = false;
	let isFinished = false;

	const finish = (err, reply) => {
		if (isFinished) {
			return;
		}
		isFinished = true;
		clearTimeout(timer);
		callback(err, reply);
	};
	const fail = (fault) =>
		finish(`${endpointHostName}: ${fault.message}`, { mayHaveBeenCharged: wasSent });

	const readReply = (response) => {
		const chunkList = [];
		response.on('data', (chunk) => chunkList.push(chunk));
		response.on('error', fail);
		response.on('end', () => {
			const replyText = Buffer.concat(chunkList).toString('utf8');
			finish('', {
				statusCode: response.statusCode,
				replyBody: parseJson(replyText),
				replyText,
				retryAfter: response.headers['retry-after'],
			});
		});
	};

	const request = https.request(
		{
			hostname: endpointHostName,
			path: endpointPath,
			method: 'POST',
			headers: {
				Authorization: `Bearer ${apiKey}`,
				'Content-Type': 'application/json',
				'Content-Length': bodyBuffer.length,
			},
		},
		readReply,
	);
	const timer = setTimeout(
		() => request.destroy(new Error(`no reply in ${requestTimeoutMs} milliseconds`)),
		requestTimeoutMs,
	);
	request.on('finish', () => {
		wasSent = true;
	});
	request.on('error', fail);
	request.end(bodyBuffer);
};

module.exports = { postJson };
