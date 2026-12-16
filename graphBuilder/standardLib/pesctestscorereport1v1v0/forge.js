'use strict';

const standardFacts = require('./standardFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makeForge({ standardFacts, releaseProfile: { labelPrefix: 'PescTestScoreReport1v1v0' } });

module.exports = moduleFunction({ moduleName });
