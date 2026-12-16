'use strict';

const { readPlace } = require('../readPlace');

const listNumbers = ({ place, found }) =>
	typeof found === 'object'
		? Object.entries(found || {}).map(([name, number]) => ({ where: `${place}.${name}`, number }))
		: [{ where: place, number: found }];

const rule = ({ structure, settings: { rangeList } }) =>
	rangeList.flatMap(({ place, smallest, largest }) =>
		listNumbers({ place, found: readPlace({ structure, place }) })
			.filter(({ number }) => !(Number.isFinite(number) && number >= smallest && number <= largest))
			.map(({ where, number }) => ({
				detail: `${where} is ${JSON.stringify(number)}, and must be a number from ${smallest} to ${largest}.`,
				where,
			})),
	);

module.exports = rule;
