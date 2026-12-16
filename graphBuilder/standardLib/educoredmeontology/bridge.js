'use strict';

// The ontology links to nothing, and no standard names its terms.

const bridgeFacts = require('./bridgeFacts.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.makeListedBridge({ bridgeFacts, subjectIdListByFileName: {}, changes: {} });

module.exports = moduleFunction();
