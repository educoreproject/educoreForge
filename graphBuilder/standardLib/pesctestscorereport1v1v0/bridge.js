'use strict';

const bridgeFacts = require('./bridgeFacts.json');
const reachableIdList = require('./bridgeData/pescTestScoreReport1v1v0ReachableSubjects.json');
const sectionNameByPath = require('./bridgeData/pescTestScoreReport1v1v0SectionPartition.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makeBridge({ bridgeFacts, reachableIdList, sectionNameByPath });

module.exports = moduleFunction();
