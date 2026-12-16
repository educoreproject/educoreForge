'use strict';

// Properties as they are in memory, made ready for Neo4j. The driver stores a plain number as a decimal
// number, so a name on the contract's integer list gets an integer. Everything else goes as it is.

const neo4j = require('neo4j-driver');
const { integerValuedPropertyNameList } = require('../../validators/graph/graphContract.json');

const integerNameSet = new Set(integerValuedPropertyNameList);

const hasNull = (propertyValue) =>
	propertyValue === null || propertyValue === undefined || (Array.isArray(propertyValue) && propertyValue.some(hasNull));

const isFraction = (propertyValue) =>
	Array.isArray(propertyValue)
		? propertyValue.some(isFraction)
		: typeof propertyValue === 'number' && !Number.isInteger(propertyValue);

const toInteger = (propertyValue) => {
	if (Array.isArray(propertyValue)) {
		return propertyValue.map(toInteger);
	}
	return typeof propertyValue === 'number' ? neo4j.int(propertyValue) : propertyValue;
};

// gives { problem } or { graphValueByName }
const toGraphValues = (propertyByName) => {
	const graphValueByName = {};
	for (const propertyName of Object.keys(propertyByName)) {
		const propertyValue = propertyByName[propertyName];
		if (hasNull(propertyValue)) {
			return { problem: `${propertyName} has a null` };
		}
		if (!integerNameSet.has(propertyName)) {
			graphValueByName[propertyName] = propertyValue;
			continue;
		}
		if (isFraction(propertyValue)) {
			return { problem: `${propertyName} must be a whole number and is ${JSON.stringify(propertyValue)}` };
		}
		graphValueByName[propertyName] = toInteger(propertyValue);
	}
	return { graphValueByName };
};

module.exports = { toGraphValues };
