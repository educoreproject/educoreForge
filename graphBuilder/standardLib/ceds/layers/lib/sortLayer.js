'use strict';

// Sorts the nodes and edges of a layer for its promotion plugin:
//
//     itemNodeList    the layer's nodes but its root. Each must be of `itemRole` and declared by the root, or it is unread
//     linkEdgeList    the edges between them and the standard
//     findNode        the node of a stableId, in the layer or in the standard
//
// Where the graph can't be read at all, only the statements' faultList says so and the lists are empty.

const rootRole = 'DmeLayerRoot';
const layerEdgeType = 'HAS_LAYER';

const sortLayer = ({ graph: { nodeList, edgeList, endpointByStableId }, itemRole, declaringEdgeType, statements }) => {
	const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));
	const findNode = (stableId) => nodeByStableId.get(stableId) || endpointByStableId.get(stableId);
	const [rootNode, secondRootNode] = nodeList.filter(({ role }) => role === rootRole);
	const looseEdgeList = edgeList.filter(({ fromStableId, toStableId }) => !findNode(fromStableId) || !findNode(toStableId));

	if (!rootNode || secondRootNode) {
		statements.faultList.push(`the layer has ${rootNode ? 'several roots' : 'no root'}`);
	}
	looseEdgeList.forEach(({ edgeType, fromStableId, toStableId }) =>
		statements.faultList.push(`the edge ${edgeType} ${fromStableId} ${toStableId} leads nowhere`)
	);
	if (statements.faultList.length > 0) {
		return { itemNodeList: [], linkEdgeList: [], findNode };
	}

	const isOfRoot = ({ edgeType, fromStableId, toStableId }) =>
		(edgeType === layerEdgeType && toStableId === rootNode.stableId) ||
		(edgeType === declaringEdgeType && fromStableId === rootNode.stableId);
	const rootEdgeList = edgeList.filter(isOfRoot);
	const itemNodeList = nodeList.filter((node) => node !== rootNode);

	rootEdgeList.forEach((edge) => statements.addUnreadOfEdge({ edge }));
	if (rootEdgeList.filter(({ edgeType }) => edgeType === layerEdgeType).length !== 1) {
		statements.addUnread(rootNode.stableId, layerEdgeType, 'not held by the standard once');
	}
	itemNodeList
		.filter(({ role, stableId }) => role !== itemRole || rootEdgeList.filter((edge) => edge.toStableId === stableId).length !== 1)
		.forEach(({ role, stableId }) => statements.addUnread(stableId, role, 'of another role, or not declared once'));

	return { rootNode, itemNodeList, linkEdgeList: edgeList.filter((edge) => !isOfRoot(edge)), findNode };
};

module.exports = sortLayer;
