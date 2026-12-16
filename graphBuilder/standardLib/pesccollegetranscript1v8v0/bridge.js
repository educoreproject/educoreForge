'use strict';

const bridgeFacts = require('./bridgeFacts.json');
const reachableIdList = require('./bridgeData/pescCollegeTranscript1v8v0ReachableSubjects.json');
const sectionNameByPath = require('./bridgeData/pescCollegeTranscript1v8v0SectionPartition.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makeBridge({ bridgeFacts, reachableIdList, sectionNameByPath });

module.exports = moduleFunction();
