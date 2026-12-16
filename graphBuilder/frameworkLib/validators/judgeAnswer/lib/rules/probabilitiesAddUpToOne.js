'use strict';

// The judge rounds each probability, so their sum may miss 1 by a little.

const { numbersAt } = require('../numbersAt');

const rule = ({ structure, settings: { placeList, largestDifference } }) =>
	placeList.flatMap((place) => {
		const numberList = numbersAt({ structure, place }).map(({ number }) => number);
		const sum = numberList.reduce((total, number) => total + number, 0);
		const wasAsked = place.split('.').reduce((value, fieldName) => value[fieldName], structure) !== null;
		return !wasAsked || Math.abs(sum - 1) <= largestDifference
			? []
			: [{ detail: `${place} adds up to ${sum}.`, where: place }];
	});

module.exports = rule;
