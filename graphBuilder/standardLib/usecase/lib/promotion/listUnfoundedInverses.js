'use strict';

// Finds the edges that say they were derived from what another use case said, where it said no such
// thing: listUnfoundedInverses({ edgeList }) gives the edges. No document has the derived ones, so
// nothing else would miss what they come from.

const relationships = require('../graph/relationships.json');
const { relationshipByEdgeType } = require('./relationshipByEdgeType');

const listUnfoundedInverses = ({ edgeList }) => {
	const isOrigin = (derived) => (edge) =>
		edge.fromStableId === derived.toStableId &&
		edge.toStableId === derived.fromStableId &&
		edge.propertyByName?.edgeOrigin === 'declared' &&
		relationships[relationshipByEdgeType[edge.edgeType]]?.inverse === relationshipByEdgeType[derived.edgeType];

	return edgeList
		.filter(({ propertyByName }) => propertyByName?.edgeOrigin === 'derivedInverse')
		.filter((derived) => !edgeList.some(isOrigin(derived)));
};

module.exports = { listUnfoundedInverses };
