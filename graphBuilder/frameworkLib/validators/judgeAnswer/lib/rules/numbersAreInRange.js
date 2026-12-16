'use strict';

const { readPlace } = require('../readPlace');

const listNumbers = ({ place, found }) =>
	typeof found === 'object'
		? Object.entries(found || {}).map(([name, number]) => ({ where: `${place}.${name}`, number }))
		: [{ where: place, number: found }];

const findWrongNumbers = ({ place, found, smallest, largest }) =>
	listNumbers({ place, found })
		.filter(({ number }) => !(Number.isFinite(number) && number >= smallest && number <= largest))
		.map(({ where, number }) => ({
			detail: `${where} is ${JSON.stringify(number)}, and must be a number from ${smallest} to ${largest}.`,
			where,
		}));

const rule = ({ structure, settings: { rangeList } }) =>
	rangeList
		.map((range) => ({ ...range, found: readPlace({ structure, place: range.place }) }))
		.filter(({ found }) => found !== undefined)
		.flatMap(findWrongNumbers);

module.exports = rule;
