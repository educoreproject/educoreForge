'use strict';

// Gives a fault for each field that the graph has no place for. Without it a new one would be lost
// without a word.

const listUnknownFields = ({ found, knownNameList, place }) =>
	Object.keys(found)
		.filter((fieldName) => !knownNameList.includes(fieldName))
		.map((fieldName) => `${place}: nothing says what ${fieldName} is`);

module.exports = { listUnknownFields };
