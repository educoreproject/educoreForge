'use strict';

// Sorts the nodes and edges of a base block for a promotion plugin:
//
//     sourceNodeList    the nodes that stand for something in the source
//     linkEdgeList      the edges between them that don't say what holds what
//     describeOwner     the stableId of what holds a node. Two owners, or none, give a text that no source has
//     faultList         why the graph can't be read at all
//
// Nodes that the program adds for its own use are left out, with their edges.

const rootRole = 'DmeStandardRoot';
const ownRoleList = ['DmeEmbedText', 'HubReference', 'HubDefinition'];

const ownerEdgeTypeByRole = {
	DmeClass: 'HAS_CLASS',
	DmeProperty: 'HAS_PROPERTY',
	DmeOptionSet: 'HAS_OPTION_SET',
	DmeOptionValue: 'HAS_VALUE',
	DmeSupport: 'HAS_SUPPORT',
};

const sortGraph = ({ nodeList, edgeList }) => {
	const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));
	const rootList = nodeList.filter(({ role }) => role === rootRole);
	const looseEdgeList = edgeList.filter(
		({ fromStableId, toStableId }) => !nodeByStableId.has(fromStableId) || !nodeByStableId.has(toStableId)
	);
	const faultList = [
		...(rootList.length === 1 ? [] : [`the graph has ${rootList.length} roots, not one`]),
		...looseEdgeList.map(
			({ edgeType, fromStableId, toStableId }) => `the edge ${edgeType} ${fromStableId} ${toStableId} leads nowhere`
		),
	];
	if (faultList.length > 0) {
		return { faultList };
	}

	const roleOf = (stableId) => nodeByStableId.get(stableId).role;
	const isOwnerEdge = ({ edgeType, toStableId }) => ownerEdgeTypeByRole[roleOf(toStableId)] === edgeType;
	const sourceEdgeList = edgeList.filter(
		({ fromStableId, toStableId }) => !ownRoleList.includes(roleOf(fromStableId)) && !ownRoleList.includes(roleOf(toStableId))
	);
	const ownerEdgeList = sourceEdgeList.filter(isOwnerEdge);
	const ownerEdgeListByChild = Object.groupBy(ownerEdgeList, ({ toStableId }) => toStableId);
	const describeOwner = ({ stableId }) =>
		(ownerEdgeListByChild[stableId] || []).map(({ fromStableId }) => fromStableId).join(' and ') || 'nothing';

	return {
		faultList,
		rootNode: rootList[0],
		nodeByStableId,
		sourceNodeList: nodeList.filter(({ role }) => role !== rootRole && !ownRoleList.includes(role)),
		ownerEdgeList,
		linkEdgeList: sourceEdgeList.filter((edge) => !isOwnerEdge(edge)),
		describeOwner,
	};
};

module.exports = sortGraph;
