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

	// Only the root holds a component.
	const isMisplacedClass = ({ edgeType, fromStableId }) => edgeType === 'HAS_CLASS' && !rootStableIdSet.has(fromStableId);

	// The edges from the root down to a node. Empty: none lead there. Nothing holds one of the nodes on the way, or they hold
	// each other in a ring, or a component is held by something else.
	const pathFromRoot = (node) => {
		const path = [];
		const seenStableIdSet = new Set();
		let { stableId } = node;
		while (!rootStableIdSet.has(stableId)) {
			const edge = ownerEdgeByStableId.get(stableId);
			if (!edge || seenStableIdSet.has(stableId) || isMisplacedClass(edge)) {
				return [];
			}
			seenStableIdSet.add(stableId);
			path.unshift(edge);
			stableId = edge.fromStableId;
		}
		return path;
	};

	// The place of an option set, and of its values, is the shape that has the enum. undefined: the root doesn't lead there.
	const placeOf = (node) => {
		const [componentEdge, ...innerEdgeList] = pathFromRoot(node);
		if (!componentEdge) {
			return undefined;
		}
		const stepList = innerEdgeList.map((edge) => {
			const step = stepByEdgeType[edge.edgeType];
			return step({ node: nodeByStableId.get(edge.toStableId), edge });
		});
		return { schemaName: nodeByStableId.get(componentEdge.toStableId).propertyByName.name, pointer: stepList.join('') };
	};

	const holderStableIdSet = new Set([...ownerEdgeByStableId.values()].map(({ fromStableId }) => fromStableId));
	const isHolder = ({ stableId }) => holderStableIdSet.has(stableId);

	return { placeOf, isOwnerEdge, isHolder, spareEdgeList };
};

module.exports = placeNodes;
