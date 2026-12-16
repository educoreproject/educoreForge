'use strict';

// The graphKit in the words of a release: node kinds for labels and roles, and IDs without the
// standard in front. It also collects the lists whose order matters.

const { nodeKindByName } = require('./nodeKinds.json');

const rootId = 'root';

// Absent is absent: no null, no empty text, no empty list becomes a property.
const isPresent = (value) => value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0);
const keepPresent = (valueByName) => Object.fromEntries(Object.entries(valueByName).filter(([, value]) => isPresent(value)));

const makeGraphWriter = ({ standardKey, labelPrefix, graphKit }) => {
	const sequenceGroups = {};
	const stableIdFor = (idInRelease) => `${standardKey}:${idInRelease}`;

	const addNode = ({ nodeKind, idInRelease, name, parentId, path = idInRelease, owningName, properties }) => {
		const { labelSuffix, role } = nodeKindByName[nodeKind];
		const { documentation } = properties;
		graphKit.makeNode({
			role,
			perStandardLabel: `${labelPrefix}${labelSuffix}`,
			stableId: stableIdFor(idInRelease),
			// readers of the graph look for a node's text in its description
			...keepPresent({ name, description: documentation }),
			structural: { parentId: stableIdFor(parentId), path, ...(owningName && { owningName }) },
			carriedProperties: keepPresent(properties),
			origin: `${nodeKind} ${idInRelease}`,
		});
	};

	const addEdge = ({ edgeType, fromId, toId, edgeProperties }) => {
		const origin = `${fromId} ${edgeType} ${toId}`;
		graphKit.addEdge({ edgeType, fromStableId: stableIdFor(fromId), toStableId: stableIdFor(toId), edgeProperties, origin });
	};

	const addOrder = ({ ownerId, listName, idList, orderSemantics }) => {
		if (idList.length > 0) {
			sequenceGroups[`${stableIdFor(ownerId)}#${listName}`] = { members: idList.map(stableIdFor), orderSemantics };
		}
	};

	return { addNode, addEdge, addOrder, sequenceGroups };
};

module.exports = { makeGraphWriter, rootId, isPresent };
