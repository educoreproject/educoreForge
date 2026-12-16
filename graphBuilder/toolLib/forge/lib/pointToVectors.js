'use strict';

const crypto = require('crypto');

const usualTextPropertyName = 'searchText';

// A block holds no vector, only a pointer worked out from the text. This gives each node that has a text to search by its
// pointer, and lists the texts whose vectors must be there.
const pointToVectors = ({ nodeList, embedder }) => {
	const { model, dimensions } = embedder;
	const textByVectorId = new Map();

	const vectorIdFor = (text) => crypto.createHash('sha256').update([model, dimensions, text].join('\0'), 'utf8').digest('hex');

	const pointedNodeList = nodeList.map((node) => {
		const { embedSourceProperty = usualTextPropertyName } = node.propertyByName;
		const text = node.propertyByName[embedSourceProperty];
		if (text === undefined) {
			return node;
		}
		const embeddingRef = vectorIdFor(text);
		textByVectorId.set(embeddingRef, text);
		return { ...node, embeddingRef };
	});

	return { nodeList: pointedNodeList, textByVectorId };
};

module.exports = { pointToVectors };
