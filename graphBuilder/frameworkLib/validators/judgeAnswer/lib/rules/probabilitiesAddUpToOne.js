'use strict';

// The judge rounds each probability, so their sum may miss 1 by a little.

const { readPlace } = require('../readPlace');

const rule = ({ structure, settings: { placeList, largestDifference } }) =>
	placeList
		.map((place) => ({ place, found: readPlace({ structure, place }) }))
		.filter(({ found }) => found !== null && found !== undefined)
		.map(({ place, found }) => ({ place, sum: Object.values(found).reduce((total, number) => total + number, 0) }))
		.filter(({ sum }) => !(Math.abs(sum - 1) <= largestDifference))
		.map(({ place, sum }) => ({ detail: `${place} adds up to ${sum}.`, where: place }));

module.exports = rule;
