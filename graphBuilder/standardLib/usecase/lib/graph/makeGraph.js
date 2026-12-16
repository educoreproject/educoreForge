'use strict';

// Makes the nodes and edges of a finished draft. Every node hangs from the root.

const labelByRole = {
	DmeUseCase: 'UcUseCase',
	DmeUserStory: 'UcUserStory',
	DmeActor: 'UcActor',
	DmeCondition: 'UcCondition',
	DmeEvent: 'UcEvent',
	DmeValueDriver: 'UcValueDriver',
	DmeSubject: 'UcSubject',
	DmeDataReference: 'UcDataReference',
	DmeExternalReference: 'UcDataReference',
	DmeResource: 'UcResource',
};

const makeGraph = ({ nodeList, edgeList, standardSource, graphKit, vocabulary }) => {
	const { rootStableId } = graphKit;

	nodeList.forEach(({ stableId, role, name, searchParts, carriedProperties, place }) => {
		graphKit.makeNode({
			role,
			perStandardLabel: labelByRole[role],
			stableId,
			name,
			structural: { parentId: rootStableId, path: stableId },
			carriedProperties,
			searchTextElement: {
				standardName: standardSource,
				// A subject that is only a part of another has no name. It is found by its ID.
				name: name ?? (role === 'DmeSubject' ? stableId : undefined),
				referenceKind: carriedProperties.referenceKind,
				...searchParts,
			},
			origin: place,
		});
		graphKit.addEdge({
			edgeType: vocabulary.rootEdgeTypeFor({ role }),
			fromStableId: rootStableId,
			toStableId: stableId,
			origin: place,
		});
	});

	edgeList.forEach(({ place, ...edge }) => graphKit.addEdge({ ...edge, origin: place }));
};

module.exports = { makeGraph };
