'use strict';

// Finds the fields that the graph has no place for: findUnknownFields({ found, kind, place }) gives
// a fault for each. A new version of the format could add one, and it would be lost without a word.

const { fieldTableByKind, citationFieldListByReferenceKind } = require('./fields.json');
const { referenceKindOf } = require('./referenceKindOf');

// What can be said of a citation depends on what it cites. A kind that nobody knows is a fault elsewhere.
const findUnknownCitationFields = ({ citation, place }) => {
	const fieldList = citationFieldListByReferenceKind[referenceKindOf(citation)] || Object.keys(citation);
	return Object.keys(citation)
		.filter((fieldName) => !fieldList.includes(fieldName))
		.map((fieldName) => `${place}.${fieldName}: a field that the graph has no place for`);
};

const findUnknownFields = ({ found, kind, place }) => {
	if (Array.isArray(found)) {
		return found.flatMap((one, index) => findUnknownFields({ found: one, kind, place: `${place}.${index}` }));
	}
	if (found === null || typeof found !== 'object') {
		return [];
	}
	if (kind === 'citation') {
		return findUnknownCitationFields({ citation: found, place });
	}
	return Object.entries(found).flatMap(([fieldName, fieldValue]) => {
		const kindOfField = fieldTableByKind[kind][fieldName];
		const fieldPlace = `${place}.${fieldName}`;
		if (kindOfField === undefined) {
			return [`${fieldPlace}: a field that the graph has no place for`];
		}
		return kindOfField ? findUnknownFields({ found: fieldValue, kind: kindOfField, place: fieldPlace }) : [];
	});
};

module.exports = { findUnknownFields };
