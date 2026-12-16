'use strict';

// The wording whose judge is shown the matching instructions beside the element.

const wording = require('../shared/matchingQuestion.wording.json');
const questionForm = require('./questionForm.json');

const moduleFunction =
	({ questionFormName } = {}) =>
	({ pluginLib }) =>
		pluginLib.makeMatchingWording({ questionFormName, wording, questionForm });

module.exports = moduleFunction({ questionFormName: 'matchingInstructionsState' });
