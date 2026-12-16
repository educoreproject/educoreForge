'use strict';

// What each kind of edge between two use cases is called in their documents.

const { fileNote, ...relationshipTable } = require('../graph/relationships.json');

const relationshipByEdgeType = Object.fromEntries(
	Object.entries(relationshipTable).map(([relationship, { edgeType }]) => [edgeType, relationship]),
);

module.exports = { relationshipByEdgeType };
