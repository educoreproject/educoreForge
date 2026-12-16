'use strict';

const standardFacts = require('./standardFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makeForge({ standardFacts, releaseProfile: { labelPrefix: 'PescAcademicEportfolio1v0v0' } });

module.exports = moduleFunction({ moduleName });
