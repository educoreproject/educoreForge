'use strict';

// The wording whose judge is shown the matching instructions beside the element.

const makeMatchingWording = require('../shared/makeMatchingWording');

const moduleFunction =
	({ questionFormName } = {}) =>
	() =>
		makeMatchingWording({ questionFormName });

module.exports = moduleFunction({ questionFormName: 'matchingInstructionsState' });
