'use strict';

// Writes the document of one use case again, from its node and what that leads to. What the
// document doesn't have is undefined.

const relationships = require('../graph/relationships.json');
const { rebuildScenario } = require('./rebuildScenario');

const { fileNote, ...relationshipTable } = relationships;
const relationshipByEdgeType = Object.fromEntries(
	Object.entries(relationshipTable).map(([relationship, { edgeType }]) => [edgeType, relationship]),
);
const requirementEdgeTypeList = ['REQUIRES', 'REQUIRES_STANDARD', 'REQUIRES_ORPHAN', 'REQUIRES_ARTIFACT'];

const rebuildSubject = ({ found: { edge, target }, rebuilders }) => {
	const { rebuildList, rebuildCitation, sayIdentifier } = rebuilders;
	const subjectForm = edge.read('subjectForm');
	if (subjectForm === 'ref') {
		return { ref: target.stableId };
	}
	if (subjectForm === 'string') {
		return target.read('name');
	}
	const listFrom = ({ edgeType, rebuild }) =>
		rebuildList({ fromStableId: target.stableId, edgeTypeList: [edgeType], rebuild });
	return {
		identifier: sayIdentifier(target.stableId),
		name: target.read('name'),
		constituents: listFrom({ edgeType: 'HAS_CONSTITUENT', rebuild: (constituent) => constituent.target.stableId }),
		comprises: listFrom({ edgeType: 'COMPRISES', rebuild: rebuildCitation }),
		governs: listFrom({ edgeType: 'GOVERNS', rebuild: rebuildCitation }),
	};
};

const rebuildRelatedUseCases = ({ caseStableId, graph }) => {
	const declaredList = graph
		.follow({ fromStableId: caseStableId, edgeTypeList: Object.keys(relationshipByEdgeType) })
		// The other use case said it, and its own document has it.
		.filter(({ edge }) => edge.read('edgeOrigin') !== 'derivedInverse')
		.map(({ edge, target }) => ({
			useCase: target.stableId,
			relationship: relationshipByEdgeType[edge.edgeType],
			notes: edge.read('notes'),
		}));
	return declaredList.length > 0 ? declaredList : undefined;
};

const rebuildUseCase = ({ caseStableId, graph, rebuilders }) => {
	const useCase = graph.openNode(caseStableId);
	const { rebuildList, sayIdentifier, sayWho } = rebuilders;
	const { rebuildCitation, rebuildCondition, rebuildEvent, rebuildResource, rebuildValueDriver } = rebuilders;

	const listFrom = (edgeTypeList, rebuild) => rebuildList({ fromStableId: caseStableId, edgeTypeList, rebuild });
	const followOne = (edgeType) => graph.follow({ fromStableId: caseStableId, edgeTypeList: [edgeType] })[0];
	const readJson = (propertyName) => {
		const jsonText = useCase.read(propertyName);
		return jsonText && JSON.parse(jsonText);
	};

	const triggerFound = followOne('TRIGGERED_BY');
	const subjectFound = followOne('HAS_SUBJECT');

	return {
		$explanation: useCase.read('editorialExplanation'),
		id: caseStableId,
		shortName: useCase.read('shortName'),
		longName: useCase.read('name'),
		level: useCase.read('level'),
		scope: useCase.read('scope'),
		frequency: useCase.read('frequency'),
		orderingAsserted: useCase.read('orderingAsserted'),
		openIssues: readJson('openIssuesJson'),
		keyConcepts: readJson('keyConceptsJson'),
		primaryActor: useCase.read('primaryActorIsNull')
			? null
			: sayWho({
					token: useCase.read('primaryActorToken'),
					fromStableId: caseStableId,
					edgeTypeList: ['HAS_PRIMARY_ACTOR'],
				}),
		actors: listFrom(['HAS_ACTOR'], ({ edge, target }) => ({
			identifier: sayIdentifier(target.stableId),
			actor: target.read('name'),
			kind: target.read('actorKind'),
			role: edge.read('role'),
			interest: edge.read('interest'),
		})),
		interestedParties: listFrom(['HAS_INTERESTED_PARTY'], ({ edge, target }) => ({
			identifier: sayIdentifier(target.stableId),
			party: target.read('name'),
			kind: edge.read('partyKind'),
			interest: edge.read('interest'),
		})),
		subject: subjectFound && rebuildSubject({ found: subjectFound, rebuilders }),
		triggeredBy: triggerFound && rebuildEvent(triggerFound),
		assumes: listFrom(['ASSUMES'], rebuildCondition),
		guarantees: listFrom(['GUARANTEES'], (found) => ({
			role: found.edge.read('role'),
			condition: rebuildCondition(found),
		})),
		valueDrivers: listFrom(['ALIGNS_WITH'], (found) => ({
			notes: found.edge.read('notes'),
			valueDriver: rebuildValueDriver(found),
		})),
		resources: listFrom(['HAS_RESOURCE'], rebuildResource),
		governs: listFrom(['GOVERNS'], rebuildCitation),
		sourceDataRequired: listFrom(requirementEdgeTypeList, rebuildCitation),
		relatedUseCases: rebuildRelatedUseCases({ caseStableId, graph }),
		scenario: rebuildScenario({ caseStableId, graph, rebuilders }),
	};
};

module.exports = { rebuildUseCase };
