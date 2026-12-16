'use strict';

// Writes the steps of a use case again. A step is one edge to its story, one to the use case that
// it invokes, or both.

const rebuildScenario = ({ caseStableId, graph, rebuilders }) => {
	const { rebuildList, makeShared, sayWho, rebuildCitation, rebuildValueDriver, rebuildResource } = rebuilders;

	const rebuildStory = makeShared((story) => {
		const listFrom = ({ edgeType, rebuild }) =>
			rebuildList({ fromStableId: story.stableId, edgeTypeList: [edgeType], rebuild });
		return {
			actor: sayWho({
				token: story.read('actorToken'),
				fromStableId: story.stableId,
				edgeTypeList: ['PERFORMED_BY', 'ACTS_ON'],
			}),
			action: story.read('name'),
			intention: story.read('intention'),
			benefit: story.read('benefit'),
			serves: listFrom({ edgeType: 'SERVES', rebuild: rebuildValueDriver }),
			consumes: listFrom({ edgeType: 'CONSUMES', rebuild: rebuildCitation }),
			produces: listFrom({ edgeType: 'PRODUCES', rebuild: rebuildCitation }),
			resources: listFrom({ edgeType: 'HAS_RESOURCE', rebuild: rebuildResource }),
		};
	});

	const rebuildStep = (foundList) => {
		const storyFound = foundList.find(({ edge }) => edge.edgeType === 'HAS_STEP');
		const invokedFound = foundList.find(({ edge }) => edge.edgeType === 'INVOKES');
		const { edge } = storyFound || invokedFound;
		// Both edges have the step's number. If they differ, the document says both, and so it shows.
		const notations = new Set(foundList.map((found) => found.edge.read('codedNotation')));
		const dependsOnJson = edge.read('dependsOnJson');
		return {
			codedNotation: [...notations].join(' and '),
			kind: edge.read('kind'),
			branchesFrom: edge.read('branchesFrom'),
			condition: edge.read('condition'),
			dependsOn: dependsOnJson && JSON.parse(dependsOnJson),
			story: storyFound && rebuildStory(storyFound),
			invokes: invokedFound && invokedFound.target.stableId,
		};
	};

	const foundList = graph.follow({ fromStableId: caseStableId, edgeTypeList: ['HAS_STEP', 'INVOKES'] });
	return [...Map.groupBy(foundList, ({ edge }) => edge.read('listPosition')).values()].map(rebuildStep);
};

module.exports = { rebuildScenario };
