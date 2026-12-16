'use strict';

// What the edges of the graph say of the rows. Nothing here asks a node whose it is: it follows the
// edges, so a field that hangs from the wrong object shows as lost and invented.
//
// The questions, the codesets and the objects hang from the root. The file says nothing of that, so
// only one that hangs elsewhere, or nowhere, is a statement: an invented one.

const { listUnreadEdgeProperties, sayUnread } = require('./listUnread');
const { sayField, sayChild, sayAsked, sayAllowed } = require('./sheetStatements');

const rootedLabelList = ['Sif260928Object', 'Sif260928Question', 'Sif260928Codeset'];

const listEdgeStatements = ({ nodeList, edgeList }) => {
	const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));
	const { stableId: rootStableId } = nodeList.find(({ role }) => role === 'DmeStandardRoot');
	const factsOf = (stableId) => nodeByStableId.get(stableId).propertyByName;
	const edgesByType = Map.groupBy(edgeList, ({ edgeType }) => edgeType);
	const edgesOf = (edgeType) => edgesByType.get(edgeType) || [];

	// --------------------------------------------------
	// WHAT HANGS FROM THE ROOT

	const rootedIdList = edgeList.filter(({ fromStableId }) => fromStableId === rootStableId).map(({ toStableId }) => toStableId);
	const neededIds = new Set(
		nodeList.filter(({ labels }) => labels.some((label) => rootedLabelList.includes(label))).map(({ stableId }) => stableId),
	);
	const rootFaultList = [
		...rootedIdList.filter((stableId) => !neededIds.delete(stableId)).map((stableId) => sayUnread("the root doesn't have", stableId)),
		...[...neededIds].map((stableId) => sayUnread('not under the root', stableId)),
	];

	// --------------------------------------------------
	// WHAT IS SAID OF A FIELD

	const sayHasInstance = ({ fromStableId, toStableId }) => {
		const { name, description, relativePath } = factsOf(fromStableId);
		return sayAsked({ xpath: factsOf(toStableId).path, name, description, relativePath });
	};

	const valueEdgesByCodeset = Map.groupBy(edgesOf('HAS_VALUE'), ({ fromStableId }) => fromStableId);
	const valueListOf = (codesetStableId) =>
		(valueEdgesByCodeset.get(codesetStableId) || [])
			.map(({ toStableId }) => factsOf(toStableId))
			.sort((first, second) => first.valueOrdinal - second.valueOrdinal)
			.map(({ name }) => name);
	const sayHasOptionSet = ({ fromStableId, toStableId }) =>
		sayAllowed({ xpath: factsOf(fromStableId).path, codeValueList: valueListOf(toStableId) });

	// A name such as StudentPersonalRefId says itself what it refers to. The others are in a list that isn't SIF's.
	const sayWrongReference = ({ fromStableId, toStableId, propertyByName }) => {
		const [fieldName, objectName] = [fromStableId, toStableId].map((stableId) => factsOf(stableId).name);
		const isWrong = propertyByName.resolvedThrough === 'objectName' && fieldName.replace(/^@/, '') !== `${objectName}RefId`;
		return isWrong ? [sayUnread(`${fromStableId} refers to ${objectName}`)] : [];
	};

	return [
		...rootFaultList,
		...edgesOf('HAS_FIELD').map(({ fromStableId, toStableId }) =>
			sayField({ xpath: factsOf(toStableId).path, objectPath: factsOf(fromStableId).path }),
		),
		...edgesOf('HAS_CHILD').map(({ fromStableId, toStableId }) =>
			sayChild({ path: factsOf(toStableId).path, parentPath: factsOf(fromStableId).path }),
		),
		...edgesOf('HAS_INSTANCE').map(sayHasInstance),
		...edgesOf('HAS_OPTION_SET')
			.filter(({ fromStableId }) => fromStableId !== rootStableId)
			.map(sayHasOptionSet),
		...edgesOf('REFERENCES_OBJECT').flatMap(sayWrongReference),
		...listUnreadEdgeProperties({ edgeList }),
	];
};

module.exports = { listEdgeStatements };
