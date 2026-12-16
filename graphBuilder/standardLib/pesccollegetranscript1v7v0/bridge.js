'use strict';

const bridgeFacts = require('./bridgeFacts.json');
const sectionNameByPath = require('./bridgeData/pescCollegeTranscript1v7v0SectionPartition.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makeBridge({ bridgeFacts, sectionNameByPath });

module.exports = moduleFunction();
