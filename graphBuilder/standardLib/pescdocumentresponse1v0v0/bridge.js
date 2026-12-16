'use strict';

const bridgeFacts = require('./bridgeFacts.json');
const reachableIdList = require('./bridgeData/pescDocumentResponse1v0v0ReachableSubjects.json');
const sectionNameByPath = require('./bridgeData/pescDocumentResponse1v0v0SectionPartition.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makeBridge({ bridgeFacts, reachableIdList, sectionNameByPath });

module.exports = moduleFunction();
