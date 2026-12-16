'use strict';

// Compares a result with what was expected of it. Only what is in expected is looked at, so a result
// may hold more; but a list must have as many members as the expected one.

const isNested = (value) => value !== null && typeof value === 'object';
const show = (value) => (value === undefined ? 'missing' : JSON.stringify(value));

// matchExpected({ expected, actual }) -> a list of texts, empty when all is as expected
const matchExpected = ({ expected, actual, where = 'the result' }) => {
	if (!isNested(expected)) {
		return expected === actual ? [] : [`${where} is ${show(actual)}, expected ${show(expected)}`];
	}
	if (!isNested(actual) || Array.isArray(actual) !== Array.isArray(expected)) {
		return [`${where} is ${show(actual)}, expected ${show(expected)}`];
	}
	if (Array.isArray(expected) && expected.length !== actual.length) {
		return [`${where} has ${actual.length} members, expected ${expected.length}`];
	}
	return Object.entries(expected).flatMap(([name, value]) =>
		matchExpected({ expected: value, actual: actual[name], where: `${where}.${name}` }),
	);
};

module.exports = { matchExpected };
