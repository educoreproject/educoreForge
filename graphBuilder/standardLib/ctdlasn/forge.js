'use strict';

const standardFacts = require('./standardFacts.json');
const vocabularyProfile = require('./vocabularyProfile.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
		pluginLib.families.jsonLdVocabulary.makeForge({ standardFacts, vocabularyProfile });

module.exports = moduleFunction({ moduleName });
