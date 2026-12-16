'use strict';

// Small readers the derived-row modules share. A property of a node is a list or one value; the
// rows hold its first value. An empty text counts as absent.

const { attempt } = require('../../../../frameworkLib/stores/lib/attempt');

const firstValueOf = (propertyValue) => (Array.isArray(propertyValue) ? propertyValue[0] : propertyValue);

const isFilledText = (candidate) => typeof candidate === 'string' && candidate.length > 0;

const filledTextOrNull = (candidate) => (isFilledText(candidate) ? candidate : null);

const nullIfAbsent = (candidate) => (candidate === undefined ? null : candidate);

// Gives { error, parsed }. JSON.parse throws; here that becomes an error.
const readJson = ({ jsonText, doing }) => {
	let outcome;
	attempt({ doing, work: () => JSON.parse(jsonText) }, (err, parsed) => {
		outcome = { error: err, parsed };
	});
	return outcome;
};

module.exports = { firstValueOf, isFilledText, filledTextOrNull, nullIfAbsent, readJson };
