'use strict';

// The numbers at a place such as judgeSummary.judgeTopProbability, each with the place it has. At the
// place there is one number, or an object of them. Null means that the question wasn't asked.

const numbersAt = ({ structure, place }) => {
	const found = place.split('.').reduce((value, fieldName) => value[fieldName], structure);
	if (found === null) {
		return [];
	}
	return typeof found === 'object'
		? Object.entries(found).map(([name, number]) => ({ where: `${place}.${name}`, number }))
		: [{ where: place, number: found }];
};

module.exports = { numbersAt };
