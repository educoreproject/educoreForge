'use strict';

// Turns a node or an edge in memory into the object on its line in a block, and back.
// The order of the names here is the order in the text.

const { propertiesInMemory, propertiesInBlock } = require('../../propertyValue');

// --------------------------------------------------
// NODES

const nodeToLine = ({ node, embeddingModelVersion }) => {
	const { stableId, sourceName, role, labels, propertyByName, embeddingRef, vectorBuffer } = node;
	const hasVector = embeddingRef !== undefined || vectorBuffer !== undefined;

	const line = {
		kind: 'node',
		ref: { source: sourceName, id: stableId },
		labels: [...labels].sort(),
		stableId,
		properties: propertiesInBlock({
			propertyByName: {
				...propertyByName,
				...(role !== undefined && { role }),
				...(hasVector && { embeddingModelVersion }),
			},
		}),
	};

	if (embeddingRef !== undefined) {
		line.embeddingRef = embeddingRef;
	}
	if (vectorBuffer !== undefined) {
		line.embedding = vectorBuffer.toString('base64');
	}
	if (hasVector) {
		line.embeddingModelVersion = embeddingModelVersion;
	}
	return line;
};

const lineToNode = ({ line }) => {
	const { role, embeddingModelVersion, ...propertyByName } = propertiesInMemory({ valueListByName: line.properties });

	return {
		stableId: line.stableId,
		sourceName: line.ref.source,
		...(role !== undefined && { role }),
		labels: line.labels,
		propertyByName,
		...(line.embeddingRef !== undefined && { embeddingRef: line.embeddingRef }),
		...(line.embedding !== undefined && { vectorBuffer: Buffer.from(line.embedding, 'base64') }),
	};
};

// --------------------------------------------------
// EDGES

const edgeToLine = ({ edge }) => ({
	kind: 'edge',
	type: edge.edgeType,
	fromRef: { source: edge.fromSourceName, id: edge.fromStableId },
	toRef: { source: edge.toSourceName, id: edge.toStableId },
	properties: propertiesInBlock({ propertyByName: edge.propertyByName }),
});

const lineToEdge = ({ line }) => ({
	edgeType: line.type,
	fromStableId: line.fromRef.id,
	toStableId: line.toRef.id,
	fromSourceName: line.fromRef.source,
	toSourceName: line.toRef.source,
	propertyByName: propertiesInMemory({ valueListByName: line.properties }),
});

// --------------------------------------------------
// THE HEADER

const headerToLine = ({ header, headerFieldList }) => {
	const line = {};
	headerFieldList.forEach(({ fieldName }) => {
		if (header[fieldName] !== undefined) {
			line[fieldName] = header[fieldName];
		}
	});
	return line;
};

module.exports = { nodeToLine, lineToNode, edgeToLine, lineToEdge, headerToLine };
