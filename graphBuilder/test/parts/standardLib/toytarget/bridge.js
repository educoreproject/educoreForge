'use strict';

// A made-up hub.

const bridgeFacts = require('./bridgeFacts.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.makeListedBridge({ bridgeFacts, subjectIdListByFileName: {}, changes: {} });

module.exports = moduleFunction();
