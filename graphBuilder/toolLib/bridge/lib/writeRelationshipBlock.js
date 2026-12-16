'use strict';

// Puts the links, and the copies of the nodes they touch, into the text of one relationship block.

const { writeBlockText, subjectForHeader } = require('../../../frameworkLib/validators/lib/blockText/blockText');

const makeHeader = ({ pairing, pair, producer }) => {
	const { source, target } = pair;
	const { embeddingModelVersion, embeddingEncoding, embeddingDtype, embeddingByteOrder, embeddingDims } =
		target.block.header;
	return {
		kind: 'header',
		blockType: 'relationship',
		serializerVersion: target.block.header.serializerVersion,
		pairA: target.standardKey,
		pairAVersion: target.version,
		pairB: source.standardKey,
		pairBVersion: source.version,
		producer,
		...(pairing.discriminator && { discriminator: pairing.discriminator }),
		embeddingModelVersion,
		embeddingEncoding,
		embeddingDtype,
		embeddingByteOrder,
		embeddingDims,
	};
};

const listRequired = ({ pair }) => [pair.source.schemaBlockRefId, pair.target.schemaBlockRefId].sort();

// What the store needs to find the earlier blocks for the same two standards.
const describeBlock = ({ pairing, pair, producer }) => ({
	subject: subjectForHeader({ header: makeHeader({ pairing, pair, producer }) }),
	requiredSchemaBlockRefIdList: listRequired({ pair }),
});

const writeRelationshipBlock = ({ pairing, pair, producer, nodeCopyList, edgeList }) =>
	writeBlockText({
		header: makeHeader({ pairing, pair, producer }),
		nodeList: nodeCopyList,
		edgeList,
		requiredSchemaBlockRefIdList: listRequired({ pair }),
	});

module.exports = { writeRelationshipBlock, describeBlock };
