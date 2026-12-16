'use strict';

// The graph's nodes as those of a release: each with its node kind, found by its label, and below its
// parent. unreadList has the nodes of no known kind, and the properties that no rule reads.
//
// "derived" in writtenProperties.json is what the program works out, or takes from the manifest entry.
// The schema files can't be asked for it.

const { nodeKindByName } = require('../graph/nodeKinds.json');
const writtenProperties = require('./writtenProperties.json');

// Nodes that the program adds for its own use.
const ownRoleList = ['DmeStandardRoot', 'DmeEmbedText', 'HubReference', 'HubDefinition'];

const namesOf = (namesByNodeKind, nodeKind) => {
	const names = namesByNodeKind[nodeKind] || [];
	return Array.isArray(names) ? names : Object.values(names);
};

const listKnownProperties = ({ nodeKind, stableUriPropertyName }) =>
	new Set([
		stableUriPropertyName,
		...writtenProperties.readOnEveryNode,
		...writtenProperties.derivedOnEveryNode,
		...namesOf(writtenProperties.propertyByAttributeByNodeKind, nodeKind),
		...namesOf(writtenProperties.qualifiedPropertyByAttributeByNodeKind, nodeKind),
		...namesOf(writtenProperties.otherReadPropertiesByNodeKind, nodeKind),
		...namesOf(writtenProperties.derivedPropertiesByNodeKind, nodeKind),
	]);

const makeCollectNodes = ({ labelPrefix, stableUriPropertyName }) => {
	const nodeKindByLabel = new Map(
		Object.entries(nodeKindByName).map(([nodeKind, { labelSuffix }]) => [`${labelPrefix}${labelSuffix}`, nodeKind]),
	);
	const knownPropertiesByNodeKind = new Map(
		Object.keys(nodeKindByName).map((nodeKind) => [nodeKind, listKnownProperties({ nodeKind, stableUriPropertyName })]),
	);

	return ({ nodeList }) => {
		const releaseNodeList = nodeList
			.filter(({ role }) => !ownRoleList.includes(role))
			.map(({ stableId, labels, propertyByName }) => ({
				stableId,
				nodeKind: nodeKindByLabel.get(labels.find((label) => nodeKindByLabel.has(label))),
				propertyByName,
				// what stands inside a definition has no place among a file's children
				isDefinition: propertyByName.documentPosition !== undefined,
			}));
		const knownNodeList = releaseNodeList.filter(({ nodeKind }) => nodeKind);
		// a code list that one element uses has that element as its parent, though it is a definition of its file
		const childrenByParent = Map.groupBy(
			knownNodeList.filter(({ isDefinition }) => !isDefinition),
			({ propertyByName }) => propertyByName.parentId,
		);

		return {
			knownNodeList,
			definitionList: knownNodeList.filter(({ isDefinition }) => isDefinition),
			ownStableIds: new Set(nodeList.filter(({ role }) => ownRoleList.includes(role)).map(({ stableId }) => stableId)),
			rootList: nodeList.filter(({ role }) => role === 'DmeStandardRoot'),
			listChildren: ({ stableId, nodeKind }) =>
				(childrenByParent.get(stableId) || []).filter((child) => child.nodeKind === nodeKind),
			unreadList: [
				...releaseNodeList.filter(({ nodeKind }) => !nodeKind).map(({ stableId }) => stableId),
				...knownNodeList.flatMap(({ stableId, nodeKind, propertyByName }) =>
					Object.entries(propertyByName)
						.filter(([propertyName]) => !knownPropertiesByNodeKind.get(nodeKind).has(propertyName))
						.map(([propertyName, value]) => `${stableId}|${propertyName}|${JSON.stringify(value)}`),
				),
			],
		};
	};
};

module.exports = makeCollectNodes;
