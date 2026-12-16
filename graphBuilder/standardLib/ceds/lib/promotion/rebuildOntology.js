'use strict';

const { rebuildTerm, makeElement, makeTextElement } = require('./rebuildTerm');
const { rootElementName, ontologyElementName, versionStatementName, aboutAttributeName } = require('../ontologyRules.json');
const { namespaceByAttributeName, elementNameByRole, ownRoleList, edgeRuleList, recordEdgeTypeByRole } = require('./rebuildRules.json');

const rootRole = 'DmeStandardRoot';
const wordRole = 'DmeVocabularyTerm';
const rootEdgeTypeByRole = { DmeClass: 'HAS_CLASS', DmeProperty: 'HAS_PROPERTY', DmeVocabularyTerm: 'HAS_SUPPORT' };
const heldRoleList = Object.keys(rootEdgeTypeByRole);
const termRoleList = [...Object.keys(elementNameByRole), wordRole];

const pushTo = ({ listByName, name, item }) => {
	const list = listByName.get(name) || [];
	list.push(item);
	listByName.set(name, list);
};

const describeEdge = ({ edgeType, fromStableId, toStableId }) => [edgeType, fromStableId, toStableId];

// --------------------------------------------------
// EDGES: what each says, and of which term

const sortEdges = ({ edgeList, nodeByStableId, classIriByCedsId }) => {
	const referenceListByTerm = new Map();
	const recordListByTerm = new Map();
	const holderCountByTerm = new Map();
	const unreadList = [];

	// The root's edges, and the one from a property's first class, say again what the nodes say.
	const saysItAgain = ({ edgeType, fromNode, toNode }) => {
		const [firstDomainId] = [toNode.propertyByName.allDomainIds || []].flat();
		if (toNode.role === 'DmeProperty') {
			const holderId = firstDomainId === undefined ? undefined : classIriByCedsId.get(firstDomainId);
			return edgeType === 'HAS_PROPERTY' && (fromNode.role === rootRole ? firstDomainId === undefined : fromNode.stableId === holderId);
		}
		return fromNode.role === rootRole && rootEdgeTypeByRole[toNode.role] === edgeType;
	};

	edgeList.forEach((edge) => {
		const { edgeType, fromStableId, toStableId, propertyByName } = edge;
		const [fromNode, toNode] = [nodeByStableId.get(fromStableId), nodeByStableId.get(toStableId)];
		Object.keys(propertyByName)
			.filter((propertyName) => propertyName !== 'provenanceTier')
			.forEach((propertyName) => unreadList.push([...describeEdge(edge), propertyName, JSON.stringify(propertyByName[propertyName])]));

		if (recordEdgeTypeByRole[toNode.role] === edgeType && termRoleList.includes(fromNode.role)) {
			pushTo({ listByName: recordListByTerm, name: fromStableId, item: toNode });
			return;
		}
		const rule = edgeRuleList.find(
			(row) => row.edgeType === edgeType && row.fromRoleList.includes(fromNode.role) && row.toRole === toNode.role
		);
		if (rule) {
			const [speakerId, iri] = rule.isSaidBy === 'from' ? [fromStableId, toStableId] : [toStableId, fromStableId];
			pushTo({ listByName: referenceListByTerm, name: speakerId, item: { statementName: rule.statementName, iri } });
			return;
		}
		if (!saysItAgain({ edgeType, fromNode, toNode })) {
			unreadList.push(describeEdge(edge));
			return;
		}
		holderCountByTerm.set(toStableId, (holderCountByTerm.get(toStableId) || 0) + 1);
	});
	return { referenceListByTerm, recordListByTerm, holderCountByTerm, unreadList };
};

// --------------------------------------------------
// THE ONTOLOGY

// Every record must be of one term, or it would be written nowhere, or twice.
const findRecordFaults = ({ nodeList, recordListByTerm }) => {
	const countByRecord = new Map();
	[...recordListByTerm.values()].flat().forEach(({ stableId }) => countByRecord.set(stableId, (countByRecord.get(stableId) || 0) + 1));
	return nodeList
		.filter(({ role, stableId }) => recordEdgeTypeByRole[role] && countByRecord.get(stableId) !== 1)
		.map(({ stableId }) => [stableId, `is a record of ${countByRecord.get(stableId) || 0} terms`]);
};

// The document has no place for the edge that holds a term, so it is counted: one for each class, property and word.
const findHolderFaults = ({ nodeList, holderCountByTerm }) =>
	nodeList
		.filter(({ role, stableId }) => heldRoleList.includes(role) && holderCountByTerm.get(stableId) !== 1)
		.map(({ stableId }) => [stableId, `is held by ${holderCountByTerm.get(stableId) || 0} edges`]);

// The publisher's document again, from the graph alone: its tree, and what in the graph has no place in it.
const rebuildOntology = ({ nodeList, edgeList }) => {
	const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));
	const looseEdge = edgeList.find(({ fromStableId, toStableId }) => !nodeByStableId.has(fromStableId) || !nodeByStableId.has(toStableId));
	if (looseEdge) {
		return { faultList: [`the edge ${describeEdge(looseEdge).join(' ')} leads nowhere`] };
	}
	const isOwn = (stableId) => ownRoleList.includes(nodeByStableId.get(stableId).role);
	const classIriByCedsId = new Map(
		nodeList.filter(({ role }) => role === 'DmeClass').map(({ stableId, propertyByName }) => [propertyByName.cedsId, stableId])
	);
	const { referenceListByTerm, recordListByTerm, holderCountByTerm, unreadList } = sortEdges({
		edgeList: edgeList.filter(({ fromStableId, toStableId }) => !isOwn(fromStableId) && !isOwn(toStableId)),
		nodeByStableId,
		classIriByCedsId,
	});

	const knownRoleList = [rootRole, ...termRoleList, ...Object.keys(recordEdgeTypeByRole), ...ownRoleList];
	const strangeList = nodeList.filter(({ role }) => !knownRoleList.includes(role)).map(({ stableId, role }) => [stableId, role]);

	const ontologyList = nodeList
		.filter(({ role }) => role === rootRole)
		.map(({ stableId, propertyByName }) =>
			makeElement({
				tag: ontologyElementName,
				attributes: { [aboutAttributeName]: stableId },
				children: [makeTextElement({ tag: versionStatementName, text: propertyByName.version })],
			})
		);
	const termList = nodeList
		.filter(({ role }) => termRoleList.includes(role))
		.map((node) =>
			rebuildTerm({
				node,
				statedReferenceList: referenceListByTerm.get(node.stableId) || [],
				recordList: recordListByTerm.get(node.stableId) || [],
				classIriByCedsId,
			})
		);

	return {
		faultList: [],
		root: makeElement({
			tag: rootElementName,
			attributes: namespaceByAttributeName,
			children: [...ontologyList, ...termList.map(({ element }) => element)],
		}),
		unreadList: [
			...unreadList,
			...strangeList,
			...findRecordFaults({ nodeList, recordListByTerm }),
			...findHolderFaults({ nodeList, holderCountByTerm }),
			...termList.flatMap((term) => term.unreadList),
		],
	};
};

module.exports = { rebuildOntology };
