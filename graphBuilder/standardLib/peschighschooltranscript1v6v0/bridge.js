'use strict';

const bridgeFacts = require('./bridgeFacts.json');
const reachableIdList = require('./bridgeData/pescHighSchoolTranscript1v6v0ReachableSubjects.json');
const sectionNameByPath = require('./bridgeData/pescHighSchoolTranscript1v6v0SectionPartition.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makeBridge({ bridgeFacts, reachableIdList, sectionNameByPath });

module.exports = moduleFunction();
