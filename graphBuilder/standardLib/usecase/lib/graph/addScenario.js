'use strict';

// Adds the steps of a use case. A step is an edge, to a story or to another use case, because the
// same story can be a step of several use cases. Its number and its conditions are on the edge.

const { addResources } = require('./addResources');
const { findPrerequisites } = require('./findPrerequisites');

const usualStepKind = 'main';

const addScenario = ({ document, caseStableId, caseName, sourceFileName, draft, addSharedThing, addCitations, memberByToken, subject }) => {
	const placeOf = (listPosition) => `${sourceFileName}.scenario.${listPosition}`;

	// --------------------------------------------------
	// STORIES

	const addPerformer = ({ stableId, actorToken, place }) => {
		// Sometimes the subject itself acts: a file arrives.
		if (subject.tokenList.includes(actorToken)) {
			draft.addEdge({ edgeType: 'ACTS_ON', fromStableId: stableId, toStableId: subject.stableId, place });
			return;
		}
		const member = memberByToken.get(actorToken);
		if (!member) {
			draft.noteFault(`${place}: ${actorToken} is neither in the cast of this use case nor its subject`);
			return;
		}
		draft.addNode({ stableId, searchParts: { actorName: member.name }, place });
		draft.addEdge({ edgeType: 'PERFORMED_BY', fromStableId: stableId, toStableId: member.stableId, place });
	};

	const addWhatStoryLeadsTo = ({ stableId, story, siteName, place }) => {
		const { serves = [], consumes, produces, resources } = story;
		const ownIdStart = `${caseName}/${siteName}`;

		serves.forEach((statement, listPosition) => {
			const driver = addSharedThing({
				kind: 'valueDriver',
				statement,
				ownStableId: `usecase:valueDriver/${ownIdStart}.serves.${listPosition}`,
				place,
			});
			draft.addEdge({
				edgeType: 'SERVES',
				fromStableId: stableId,
				toStableId: driver.stableId,
				edgeProperties: { listPosition, statedInline: driver.statedInline },
				place,
			});
		});
		addCitations({
			citationList: consumes,
			edgeType: 'CONSUMES',
			fromStableId: stableId,
			ownIdStart: `${ownIdStart}.consumes`,
			place: `${place}.consumes`,
		});
		addCitations({
			citationList: produces,
			edgeType: 'PRODUCES',
			fromStableId: stableId,
			ownIdStart: `${ownIdStart}.produces`,
			place: `${place}.produces`,
		});
		addResources({
			resourceList: resources,
			fromStableId: stableId,
			ownIdStart: `${ownIdStart}.resources`,
			place: `${place}.resources`,
			draft,
		});
	};

	const addStory = ({ story: statement, codedNotation }, listPosition) => {
		if (!statement) {
			return undefined;
		}
		const place = `${placeOf(listPosition)}.story`;
		const siteName = `step.${codedNotation}`;
		const ownStableId = `usecase:story/${caseName}/${siteName}`;
		const shared = addSharedThing({ kind: 'story', statement, ownStableId, place });
		const { stableId, definition: story, isDefinedHere } = shared;
		addPerformer({ stableId, actorToken: story.actor, place });
		if (isDefinedHere) {
			addWhatStoryLeadsTo({ stableId, story, siteName, place });
		}
		return shared;
	};

	// --------------------------------------------------
	// STEPS

	const describeStep = ({ step, listPosition, prerequisiteList }) => {
		const { codedNotation, kind, branchesFrom, condition, dependsOn } = step;
		return {
			// "3a" is a branch of step 3.
			number: { codedNotation, position: parseInt(codedNotation, 10), listPosition },
			details: {
				kind,
				effectiveKind: kind || usualStepKind,
				branchesFrom,
				condition,
				dependsOnJson: dependsOn && JSON.stringify(dependsOn),
				derivedPrerequisiteListJson: JSON.stringify(prerequisiteList),
			},
		};
	};

	const addStep = ({ step, listPosition, story, prerequisiteList }) => {
		const { number, details } = describeStep({ step, listPosition, prerequisiteList });
		const place = placeOf(listPosition);
		const addStepEdge = (edge) => draft.addEdge({ fromStableId: caseStableId, place, ...edge });

		if (story) {
			addStepEdge({
				edgeType: 'HAS_STEP',
				toStableId: story.stableId,
				edgeProperties: { ...number, ...details, statedInline: story.statedInline },
			});
		}
		if (step.invokes) {
			// With a story, the details are on the story's edge.
			addStepEdge({
				edgeType: 'INVOKES',
				toStableId: step.invokes,
				edgeProperties: story ? number : { ...number, ...details },
			});
		}
		if (!story && !step.invokes) {
			draft.noteFault(`${place}: a step needs a story or a use case that it invokes`);
		}
	};

	const { scenario } = document;
	const storyList = scenario.map(addStory);
	const prerequisiteTable = findPrerequisites({
		stepList: scenario.map(({ codedNotation }, listPosition) => ({ ...storyList[listPosition]?.definition, codedNotation })),
	});
	scenario.forEach((step, listPosition) =>
		addStep({ step, listPosition, story: storyList[listPosition], prerequisiteList: prerequisiteTable[listPosition] }),
	);
};

module.exports = { addScenario };
