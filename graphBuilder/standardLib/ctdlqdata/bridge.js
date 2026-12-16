'use strict';

const bridgeFacts = require('./bridgeFacts.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.families.jsonLdVocabulary.makeBridge({ bridgeFacts, subjectIdListByFileName: {} });

module.exports = moduleFunction();
