'use strict';

// Makes the nodes of the structures file. They belong to SEDM as a whole, so all hang from the root.

const makeStructureNodes = ({ itemList, graphKit, vocabulary }) => {
	const { rootStableId } = graphKit;

	itemList.forEach(({ stableId, perStandardLabel, name, description, path, owningName, carriedProperties, referenceList, place }) => {
		graphKit.makeNode({
			role: 'DmeSupport',
			perStandardLabel,
			stableId,
			name,
			description,
			structural: { parentId: rootStableId, path, owningName },
			carriedProperties,
			origin: place,
		});
		graphKit.addEdge({
			edgeType: vocabulary.rootEdgeTypeFor({ role: 'DmeSupport' }),
			fromStableId: rootStableId,
			toStableId: stableId,
			origin: place,
		});
		referenceList.forEach(({ locator, toStableId }) =>
			graphKit.addEdge({ edgeType: 'REFERENCES', fromStableId: stableId, toStableId, edgeProperties: { locator }, origin: place }),
		);
	});
};

module.exports = { makeStructureNodes };
