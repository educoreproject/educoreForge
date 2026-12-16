'use strict';

const bridgeFacts = require('./bridgeFacts.json');
const sectionNameByPath = require('./bridgeData/pescHighSchoolTranscript1v6v0SectionPartition.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makeBridge({ bridgeFacts, sectionNameByPath });

module.exports = moduleFunction();
