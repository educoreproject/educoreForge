'use strict';

// LIF's links. Six properties are not in the list of elements to ask about: their descriptions name the CEDS element they
// stand for, so the judge would read the answer.

const bridgeFacts = require('./bridgeFacts.json');
const judgedIdList = require('./bridgeData/lifJudgedSubjects.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.makeListedBridge({
			bridgeFacts,
			subjectIdListByFileName: { 'bridgeData/lifJudgedSubjects.json': judgedIdList },
			changes: {},
		});

module.exports = moduleFunction();
