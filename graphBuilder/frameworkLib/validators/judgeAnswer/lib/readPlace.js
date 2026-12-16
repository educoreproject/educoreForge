'use strict';

// What an answer has at a place such as judgeSummary.judgeTopProbability. It holds one
// number, an object of them, or null when nothing was asked. A judge that has no such number leaves
// it out, and this gives undefined. The field list has settled which may be left out.

const readPlace = ({ structure, place }) =>
	place.split('.').reduce((value, fieldName) => value?.[fieldName], structure);

module.exports = { readPlace };
