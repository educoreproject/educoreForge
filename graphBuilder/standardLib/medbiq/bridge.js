'use strict';

const bridgeFacts = require('./bridgeFacts.json');
const judgedSubjectIdList = require('./bridgeData/medbiqJudgedSubjects.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.makeListedBridge({
			bridgeFacts,
			subjectIdListByFileName: { 'bridgeData/medbiqJudgedSubjects.json': judgedSubjectIdList },
			changes: {},
		});

module.exports = moduleFunction();
