'use strict';

// Writes any kind of block. The nodes and edges may come in any order. The writer sorts them; it
// doesn't repair them.

const { getBlockKind } = require('../../blockKinds');
const { nodeToLine, edgeToLine, headerToLine } = require('./lineForms');
const { sortNodes, sortEdges } = require('./lineOrder');
const { startText } = require('./textPieces');
const { nameBlock } = require('./subjectForms');

const writeBlockText = ({ header, nodeList, edgeList, requiredSchemaBlockRefIdList }) => {
	const { blockType, embeddingModelVersion } = header;
	const { specification } = getBlockKind({ blockType });
	const sortedNodeList = sortNodes({ nodeList });
	const sortedEdgeList = sortEdges({ edgeList, header, specification });

	const { addLine, finishText } = startText();
	addLine(headerToLine({ header, headerFieldList: specification.headerFieldList }));
	sortedNodeList.forEach((node) => addLine(nodeToLine({ node, embeddingModelVersion })));
	sortedEdgeList.forEach((edge) => addLine(edgeToLine({ edge })));
	const { textBuffer, textHash } = finishText();

	const block = {
		schemaBlockRefId: textHash,
		blockType,
		...nameBlock({ header }),
		requiredSchemaBlockRefIdList,
		header,
		nodeByStableId: new Map(sortedNodeList.map((node) => [node.stableId, node])),
		edgeList: sortedEdgeList,
		blockBuffer: textBuffer,
	};
	return { block, nodeCount: sortedNodeList.length, edgeCount: sortedEdgeList.length };
};

module.exports = { writeBlockText };
