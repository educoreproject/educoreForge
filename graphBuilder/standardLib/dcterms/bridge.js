'use strict';

// DC Terms links to nothing. Other standards use its terms, and name them by their address, which is the ID here.

const bridgeFacts = require('./bridgeFacts.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.makeListedBridge({ bridgeFacts, subjectIdListByFileName: {}, changes: {} });

module.exports = moduleFunction();
