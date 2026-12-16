'use strict';

const standardFacts = require('./standardFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makePromotion({ standardFacts, releaseProfile: { labelPrefix: 'PescHighSchoolTranscript1v6v0' } });

module.exports = moduleFunction({ moduleName });
