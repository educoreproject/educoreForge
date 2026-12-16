'use strict';

const rule = ({ structure, settings: { appliesWhenFieldIsAbsent } }) => {
	if (structure[appliesWhenFieldIsAbsent] !== undefined) {
		return [];
	}
	const bridgedKeys = new Set(structure.bridgeList.flatMap(({ source, target }) => [source, target]));
	return [...bridgedKeys]
		.filter((standardKey) => !structure.standardList.includes(standardKey))
		.map((standardKey) => ({ detail: `${standardKey} is not there.`, where: 'standardList' }));
};

module.exports = rule;
