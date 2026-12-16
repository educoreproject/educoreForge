'use strict';

// How links are found, by the pairing's matchBasis. Each gives
// { decisionRecordList, linkFacts, answerCounts }, or { edgeList, linkFacts, … } for a family.

const { findJudgedLinks } = require('./judgedLinks');
const { findStatedLinks } = require('./statedLinks');
const { findFamilyLinks } = require('./familyLinks');

module.exports = {
	derived: findJudgedLinks,
	declared: findStatedLinks,
	declaredNodeIdentity: findStatedLinks,
	structural: findFamilyLinks,
};
