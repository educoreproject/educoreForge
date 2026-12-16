'use strict';

const escapePointer = require('../escapePointer');

const ownerEdgeTypeList = ['HAS_CLASS', 'HAS_PROPERTY', 'HAS_OPTION_SET', 'HAS_VALUE'];

// Where each node stands in the publisher's documents: a component, and a JSON pointer inside it. A node stands where the
// node that holds it stands, and a little further; so its place comes from the edges and not from what it says of itself.
const placeNodes = ({ nodeByStableId, edgeList, rootStableIdSet }) => {
	const ownerEdgeByStableId = new Map();
	const spareEdgeList = [];

	// An object in the middle of a schema is held by a REFERENCES edge. A component is only pointed at by one.
	const isInlineClass = ({ propertyByName }) => propertyByName.sitePointer !== undefined;
	const isOwnerEdge = ({ edgeType, toStableId }) =>
		ownerEdgeTypeList.includes(edgeType) ||
		(edgeType === 'REFERENCES' && isInlineClass(nodeByStableId.get(toStableId)));

	edgeList.filter(isOwnerEdge).forEach((edge) => {
		if (ownerEdgeByStableId.has(edge.toStableId)) {
			spareEdgeList.push(edge);
			return;
		}
		ownerEdgeByStableId.set(edge.toStableId, edge);
	});

	const stepByEdgeType = {
		HAS_PROPERTY: ({ node }) => `/properties/${escapePointer(node.propertyByName.name)}`,
		HAS_OPTION_SET: ({ node }) => node.propertyByName.enumLocator.slice(0, -'/enum'.length),
		HAS_VALUE: () => '',
		REFERENCES: ({ edge }) => edge.propertyByName.locator,
	};

	// The place of an option set, and of its values, is the shape that has the enum. undefined: nothing holds the node.
	const placeOf = (node) => {
		const edge = ownerEdgeByStableId.get(node.stableId);
		if (!edge) {
			return undefined;
		}
		if (rootStableIdSet.has(edge.fromStableId)) {
			return { schemaName: node.propertyByName.name, pointer: '' };
		}
		const ownerPlace = placeOf(nodeByStableId.get(edge.fromStableId));
		return (
			ownerPlace && {
				schemaName: ownerPlace.schemaName,
				pointer: `${ownerPlace.pointer}${stepByEdgeType[edge.edgeType]({ node, edge })}`,
			}
		);
	};

	const holderStableIdSet = new Set([...ownerEdgeByStableId.values()].map(({ fromStableId }) => fromStableId));
	const isHolder = ({ stableId }) => holderStableIdSet.has(stableId);

	return { placeOf, isOwnerEdge, isHolder, spareEdgeList };
};

module.exports = placeNodes;
