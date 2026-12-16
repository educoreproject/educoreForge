'use strict';

const { numbersAt } = require('../numbersAt');

const rule = ({ structure, settings: { rangeList } }) =>
	rangeList.flatMap(({ place, smallest, largest }) =>
		numbersAt({ structure, place })
			.filter(({ number }) => !Number.isFinite(number) || number < smallest || number > largest)
			.map(({ where, number }) => ({
				detail: `${where} is ${JSON.stringify(number)}, and must be a number from ${smallest} to ${largest}.`,
				where,
			})),
	);

module.exports = rule;
