'use strict';

const { assembleNode, assembleEdge } = require('./assembleNode');
const { makeSearchText } = require('./makeSearchText');
const makeNodeFaults = require('./nodeFaults');

// What a plugin makes its nodes and edges with; a new one for each forge. The plugin gets graphKit. The tool keeps finishGraph.
// A fault is noted and the plugin goes on, so that one run shows several.
const makeGraphKit = ({ standardFacts, rootNode }) => {
	const { isCleanStableId, findNodeFaults, findEdgeFaults } = makeNodeFaults({ standardFacts });
	const { standardSource, nonEmbeddableRoleList } = standardFacts;
	const nodeByStableId = new Map([[rootNode.stableId, rootNode]]);
	const edgeList = [];
	const usedEdgeSet = new Set();
	const faultList = [];

	const noteFaults = ({ what, origin, foundList }) => {
		faultList.push(...foundList.map((found) => `${what} (from ${origin || 'a place the plugin does not name'}): ${found}`));
	};

	// --------------------------------------------------
	// NODES

	const makeNode = (nodeRequest) => {
		const { role, perStandardLabel, stableId, name, description, structural = {}, carriedProperties, origin } = nodeRequest;
		const { searchTextElement } = nodeRequest;
		const hasSearchText = !nonEmbeddableRoleList.includes(role);
		const searchText = hasSearchText
			? makeSearchText({ role, name, owningName: structural.owningName, standardSource, searchTextElement })
			: undefined;

		noteFaults({
			what: `the node ${stableId}`,
			origin,
			foundList: [
				...findNodeFaults({ nodeRequest, isUsed: nodeByStableId.has(stableId) }),
				...(searchText === '' ? ['it has nothing to make its search text of'] : []),
			],
		});

		nodeByStableId.set(
			stableId,
			assembleNode({
				standardFacts,
				role,
				labelList: [perStandardLabel, role],
				stableId,
				propertyByName: {
					name,
					searchText,
					parentId: structural.parentId,
					path: structural.path,
					description,
					...carriedProperties,
				},
			})
		);
	};

	// --------------------------------------------------
	// EDGES

	const addEdge = ({ edgeType, fromStableId, toStableId, edgeProperties, origin }) => {
		const edgeText = JSON.stringify([edgeType, fromStableId, toStableId, edgeProperties]);
		noteFaults({
			what: `the edge ${fromStableId} ${edgeType} ${toStableId}`,
			origin,
			foundList: [
				...findEdgeFaults({ edgeType, fromStableId, toStableId, edgeProperties }),
				...(usedEdgeSet.has(edgeText) ? ['the same edge was made before'] : []),
			],
		});
		usedEdgeSet.add(edgeText);
		edgeList.push(assembleEdge({ standardFacts, edgeType, fromStableId, toStableId, edgeProperties }));
	};

	const addOptionValue = ({ optionSetStableId, optionValueStableId, path, owningName, origin, ...nodeRequest }) => {
		makeNode({
			...nodeRequest,
			role: 'DmeOptionValue',
			stableId: optionValueStableId,
			structural: { parentId: optionSetStableId, path, owningName },
			origin,
		});
		addEdge({ edgeType: 'HAS_VALUE', fromStableId: optionSetStableId, toStableId: optionValueStableId, origin });
	};

	// --------------------------------------------------
	// THE FINISHED GRAPH

	const findLooseEnds = () =>
		edgeList.flatMap(({ edgeType, fromStableId, toStableId }) =>
			[fromStableId, toStableId]
				.filter((endStableId) => !nodeByStableId.has(endStableId))
				.map((endStableId) => `the edge ${fromStableId} ${edgeType} ${toStableId}: the node ${endStableId} was never made`)
		);

	const finishGraph = () => ({
		nodeList: [...nodeByStableId.values()],
		edgeList,
		faultList,
		looseEndList: findLooseEnds(),
	});

	return {
		graphKit: Object.freeze({ makeNode, addEdge, addOptionValue, isCleanStableId, rootStableId: rootNode.stableId }),
		finishGraph,
	};
};

module.exports = { makeGraphKit };
