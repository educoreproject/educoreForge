'use strict';

// Writes any kind of block. The nodes and edges may come in any order. The writer sorts them; it
// doesn't repair them. The block it returns is made from the lines it wrote, so that it is the same
// block that a reader of the text gets.

const { getBlockKind } = require('../../blockKinds');
const { nodeToLine, lineToNode, edgeToLine, lineToEdge, headerToLine } = require('./lineForms');
const { sortNodes, sortEdges } = require('./lineOrder');
const { startText } = require('./textPieces');
const { nameBlock } = require('./subjectForms');

const writeBlockText = ({ header, nodeList, edgeList, requiredSchemaBlockRefIdList }) => {
	const { blockType, embeddingModelVersion } = header;
	const { specification } = getBlockKind({ blockType });
	const { addLine, finishText } = startText();

	const headerLine = headerToLine({ header, headerFieldList: specification.headerFieldList });
	addLine(headerLine);

	const writtenNodeList = sortNodes({ nodeList }).map((node) => {
		const line = nodeToLine({ node, embeddingModelVersion });
		addLine(line);
		return lineToNode({ line });
	});
	const writtenEdgeList = sortEdges({ edgeList, header, specification }).map((edge) => {
		const line = edgeToLine({ edge });
		addLine(line);
		return lineToEdge({ line });
	});
	const { textBuffer, textHash } = finishText();

	const block = {
		schemaBlockRefId: textHash,
		blockType,
		...nameBlock({ header }),
		requiredSchemaBlockRefIdList,
		header: headerLine,
		nodeByStableId: new Map(writtenNodeList.map((node) => [node.stableId, node])),
		edgeList: writtenEdgeList,
		blockBuffer: textBuffer,
	};
	return { block, nodeCount: writtenNodeList.length, edgeCount: writtenEdgeList.length };
};

module.exports = { writeBlockText };
