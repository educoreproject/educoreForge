'use strict';

// The wording whose judge is shown the definition of the construct that owns the element.

const makeMatchingWording = require('../shared/makeMatchingWording');

const moduleFunction =
	({ questionFormName } = {}) =>
	() =>
		makeMatchingWording({ questionFormName });

module.exports = moduleFunction({ questionFormName: 'owningConstructDefinitionState' });
