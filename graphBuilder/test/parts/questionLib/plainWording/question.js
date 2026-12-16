'use strict';

const wording = require('../../../../questionLib/shared/matchingQuestion.wording.json');
const questionForm = require('./questionForm.json');

const moduleFunction =
	({ questionFormName } = {}) =>
	({ pluginLib }) =>
		pluginLib.makeMatchingWording({ questionFormName, wording, questionForm });

module.exports = moduleFunction({ questionFormName: 'plainWording' });
