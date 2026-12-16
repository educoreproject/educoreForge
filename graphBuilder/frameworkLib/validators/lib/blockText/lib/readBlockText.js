'use strict';

// Reads any kind of block, one line at a time.

const { lineToNode, lineToEdge } = require('./lineForms');
const { forEachLine } = require('./forEachLine');

const readBlockText = ({ blockBuffer, onHeader, onNode, onEdge }) => {
	let nodeCount = 0;
	let edgeCount = 0;

	const readLineByKind = {
		header: (line) => onHeader(line),
		node: (line) => {
			nodeCount += 1;
			onNode(lineToNode({ line }));
		},
		edge: (line) => {
			edgeCount += 1;
			onEdge(lineToEdge({ line }));
		},
	};

	forEachLine({
		textBuffer: blockBuffer,
		onLine: ({ lineText }) => {
			const line = JSON.parse(lineText);
			readLineByKind[line.kind](line);
		},
	});
	return { nodeCount, edgeCount };
};

// The whole block in memory, as the shelf holds it: blockRow is what the store's getBlock gives.
const readWholeBlock = ({ blockRow }) => {
	const { blockBuffer, schemaBlockRefId, blockType, subject, version, requiredSchemaBlockRefIdList } = blockRow;
	const block = {
		schemaBlockRefId,
		blockType,
		subject,
		version,
		requiredSchemaBlockRefIdList,
		header: undefined,
		nodeByStableId: new Map(),
		edgeList: [],
	};
	readBlockText({
		blockBuffer,
		onHeader: (header) => {
			block.header = header;
		},
		onNode: (node) => block.nodeByStableId.set(node.stableId, node),
		onEdge: (edge) => block.edgeList.push(edge),
	});
	return block;
};

module.exports = { readBlockText, readWholeBlock };
