'use strict';

// One text for one thing: compact JSON with the names in alphabetical order at every level, so that
// the same facts always have the same hash.

const { createHash } = require('crypto');

const sha256 = (content) => createHash('sha256').update(content).digest('hex');

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

const sortNames = (thing) => {
	if (Array.isArray(thing)) {
		return thing.map(sortNames);
	}
	if (thing === null || typeof thing !== 'object') {
		return thing;
	}
	return Object.fromEntries(
		Object.keys(thing)
			.sort()
			.map((name) => [name, sortNames(thing[name])]),
	);
};

const writeCompactText = (thing) => JSON.stringify(sortNames(thing));

module.exports = { sha256, compareText, writeCompactText };
