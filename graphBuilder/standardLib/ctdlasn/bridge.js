'use strict';

const bridgeFacts = require('./bridgeFacts.json');
const judgedIdList = require('./bridgeData/ctdlasnJudgedSubjectIdList.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.families.jsonLdVocabulary.makeBridge({
			bridgeFacts,
			subjectIdListByFileName: { 'bridgeData/ctdlasnJudgedSubjectIdList.json': judgedIdList },
		});

module.exports = moduleFunction();
