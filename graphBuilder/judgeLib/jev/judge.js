'use strict';

// Jev, the judge. It is asked one question and answers with numbers: a choice, a confidence and a
// probability for each card. A second question asks how the chosen card relates to the element.

const settings = require('./settings.json');
const { makeJudge } = require('./lib/makeJudge');
const { postJson } = require('./lib/postJson');

const moduleFunction = () => () =>
	makeJudge({
		settings,
		postJson,
		waitMilliseconds: (milliseconds, callback) => setTimeout(callback, milliseconds),
		environment: process.env,
	});

module.exports = moduleFunction();
