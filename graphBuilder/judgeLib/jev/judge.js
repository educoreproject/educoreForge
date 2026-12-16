'use strict';

// SIBLING CODE, ON PURPOSE (TQ, 2026-12-16). The educore website's Rosetta, which helps a person find a matching element,
// does this same work with its own search, question and judge (educore/system/code/server/lib/standards-query/rosetta/,
// retrieveCandidates.js and rosettaJudgeEngine.js). The two projects never depend on each other's code, and their judges
// need not agree. But they are one idea: when you make something better here, think whether Rosetta wants it too, and
// the reverse.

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
