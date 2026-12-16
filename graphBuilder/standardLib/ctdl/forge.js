'use strict';

const standardFacts = require('./standardFacts.json');
const vocabularyProfile = require('./vocabularyProfile.json');
const hubFacts = require('./hubFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
		pluginLib.families.jsonLdVocabulary.makeForge({ standardFacts, vocabularyProfile, hubFacts });

module.exports = moduleFunction({ moduleName });
