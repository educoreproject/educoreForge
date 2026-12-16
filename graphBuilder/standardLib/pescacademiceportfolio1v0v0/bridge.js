'use strict';

const bridgeFacts = require('./bridgeFacts.json');
const reachableIdList = require('./bridgeData/pescAcademicEportfolio1v0v0ReachableSubjects.json');
const sectionNameByPath = require('./bridgeData/pescAcademicEportfolio1v0v0SectionPartition.json');

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.families.pescRelease.makeBridge({ bridgeFacts, reachableIdList, sectionNameByPath });

module.exports = moduleFunction();
