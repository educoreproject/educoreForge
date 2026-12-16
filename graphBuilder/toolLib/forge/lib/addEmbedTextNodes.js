'use strict';

const crypto = require('crypto');
const { assembleNode, assembleEdge } = require('./assembleNode');

const role = 'DmeEmbedText';

const hashText = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

const textListOf = (propertyValue) =>
	(propertyValue === undefined ? [] : [].concat(propertyValue)).map((text) => text.trim()).filter((text) => text !== '');

// Every place a text stands: which node, which of its properties.
const findOccurrences = ({ nodeList, textPropertyListByRole }) =>
	nodeList.flatMap((node) =>
		(textPropertyListByRole[node.role] || []).flatMap((propertyName) =>
			textListOf(node.propertyByName[propertyName]).map((text) => ({ text, propertyName, sourceStableId: node.stableId }))
		)
	);

// A property in the facts that no node of its role has means that the facts are wrong.
const findUnusedFacts = ({ nodeList, textPropertyListByRole }) =>
	Object.entries(textPropertyListByRole).flatMap(([sourceRole, propertyNameList]) => {
		const roleNodeList = nodeList.filter((node) => node.role === sourceRole);
		return propertyNameList
			.filter((propertyName) => !roleNodeList.some((node) => node.propertyByName[propertyName] !== undefined))
			.map((propertyName) => `embedTextFacts names ${propertyName} of ${sourceRole}, which no node has`);
	});

const groupByText = (occurrenceList) => {
	const propertyNamesBySourceByText = new Map();
	occurrenceList.forEach(({ text, propertyName, sourceStableId }) => {
		const propertyNamesBySource = propertyNamesBySourceByText.get(text) || new Map();
		const propertyNames = propertyNamesBySource.get(sourceStableId) || new Set();
		propertyNamesBySourceByText.set(text, propertyNamesBySource.set(sourceStableId, propertyNames.add(propertyName)));
	});
	return propertyNamesBySourceByText;
};

// A small node for each different text, so that a search can find a name or a description by itself.
const addEmbedTextNodes = ({ standardFacts, rootStableId, nodeList, edgeList }) => {
	const { embedTextFacts } = standardFacts;
	if (!embedTextFacts) {
		return { faultList: [], nodeList, edgeList };
	}
	const { embedTextLabel, textPropertyListByRole } = embedTextFacts;
	const folderStableId = rootStableId.endsWith('/') ? rootStableId : `${rootStableId}/`;

	const makeTextNode = ({ text, path }) =>
		assembleNode({
			standardFacts,
			role,
			labelList: [embedTextLabel, role],
			stableId: `${folderStableId}${path}`,
			propertyByName: {
				parentId: rootStableId,
				path,
				text,
				embedSourceProperty: 'text',
				vectorPropertyName: 'textEmbedding',
			},
		});

	const makeTextEdges = ({ path, propertyNamesBySource }) =>
		[...propertyNamesBySource].map(([sourceStableId, propertyNames]) =>
			assembleEdge({
				standardFacts,
				edgeType: 'EMBEDS_TEXT_OF',
				fromStableId: `${folderStableId}${path}`,
				toStableId: sourceStableId,
				edgeProperties: { propertyNameList: [...propertyNames].sort() },
			})
		);

	const textList = [...groupByText(findOccurrences({ nodeList, textPropertyListByRole }))].map(
		([text, propertyNamesBySource]) => ({ text, path: `embedText/${hashText(text)}`, propertyNamesBySource })
	);

	return {
		faultList: findUnusedFacts({ nodeList, textPropertyListByRole }),
		nodeList: [...nodeList, ...textList.map(makeTextNode)],
		edgeList: [...edgeList, ...textList.flatMap(makeTextEdges)],
	};
};

module.exports = { addEmbedTextNodes };
