'use strict';

// SIBLING CODE, ON PURPOSE (TQ, 2026-12-16). The educore website's Rosetta, which helps a person find a matching element,
// does this same work with its own search, question and judge (educore/system/code/server/lib/standards-query/rosetta/,
// retrieveCandidates.js and rosettaJudgeEngine.js). The two projects never depend on each other's code, and their judges
// need not agree. But they are one idea: when you make something better here, think whether Rosetta wants it too, and
// the reverse.

// The wording whose judge is shown the matching instructions beside the element.

const wording = require('../shared/matchingQuestion.wording.json');
const questionForm = require('./questionForm.json');

const moduleFunction =
	({ questionFormName } = {}) =>
	({ pluginLib }) =>
		pluginLib.makeMatchingWording({ questionFormName, wording, questionForm });

module.exports = moduleFunction({ questionFormName: 'matchingInstructionsState' });
