'use strict';

// What an answer has at a place such as judgeSummary.judgeTopProbability. The field list has settled
// that the place is there. It holds one number, an object of them, or null when nothing was asked.

const readPlace = ({ structure, place }) =>
	place.split('.').reduce((value, fieldName) => value[fieldName], structure);

module.exports = { readPlace };
