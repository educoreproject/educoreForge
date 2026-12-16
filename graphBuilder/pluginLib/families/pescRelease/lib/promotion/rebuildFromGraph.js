'use strict';

// The graph as schema files, and what it has that isn't in them: { rebuiltFileList, unreadList, faultList }

const makeCollectNodes = require('./collectNodes');
const { compareEdges } = require('./compareEdges');
const { findDerivedFaults } = require('./findDerivedFaults');
const { writeSchemaFiles } = require('./writeSchemaFiles');

// No file says these. The release comes from its manifest entry, and an occurrence from the walk.
const unwrittenKindList = ['release', 'occurrence'];

const makeRebuildFromGraph = ({ labelPrefix, stableUriPropertyName }) => {
	const collectNodes = makeCollectNodes({ labelPrefix, stableUriPropertyName });

	return ({ nodeList, edgeList }) => {
		const stableIds = new Set(nodeList.map(({ stableId }) => stableId));
		const looseEdge = edgeList.find(({ fromStableId, toStableId }) => !stableIds.has(fromStableId) || !stableIds.has(toStableId));
		if (looseEdge) {
			const { edgeType, fromStableId, toStableId } = looseEdge;
			return { faultList: [`the edge ${edgeType} ${fromStableId} ${toStableId} leads nowhere`] };
		}
		const { knownNodeList, definitionList, ownStableIds, rootList, listChildren, unreadList } = collectNodes({ nodeList });
		if (rootList.length !== 1) {
			return { faultList: [`it has ${rootList.length} roots`] };
		}
		const rootStableId = rootList[0].stableId;

		const groupByStableId = new Map(
			knownNodeList.filter(({ nodeKind }) => nodeKind === 'group').map((node) => [node.stableId, node]),
		);
		const groupEdgesByOwner = Map.groupBy(
			edgeList.filter(({ edgeType, toStableId }) => edgeType === 'REFERENCES' && groupByStableId.has(toStableId)),
			({ fromStableId }) => fromStableId,
		);
		const listGroups = ({ stableId }) =>
			(groupEdgesByOwner.get(stableId) || []).map(({ toStableId }) => groupByStableId.get(toStableId));

		const written = writeSchemaFiles({ rootStableId, definitionList, listChildren, listGroups });
		const edges = compareEdges({ knownNodeList, definitionList, ownStableIds, rootStableId, edgeList });
		const unwrittenList = knownNodeList
			.filter(({ stableId, nodeKind }) => !unwrittenKindList.includes(nodeKind) && !written.writtenIds.has(stableId))
			.map(({ stableId }) => stableId);

		return {
			rebuiltFileList: written.rebuiltFileList,
			unreadList: [...unreadList, ...unwrittenList, ...edges.unreadList],
			faultList: [...written.faultList, ...edges.faultList, ...findDerivedFaults({ knownNodeList, listChildren })],
		};
	};
};

module.exports = makeRebuildFromGraph;
