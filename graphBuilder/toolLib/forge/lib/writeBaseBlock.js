'use strict';

const { writeBlockText } = require('../../../frameworkLib/validators/lib/blockText/blockText');

const makeHeader = ({ standardFacts, versionFacts, embedder }) => ({
	kind: 'header',
	blockType: 'standardBase',
	serializerVersion: '2',
	standardKey: standardFacts.standardKey,
	version: versionFacts.version === 'unknown' ? `unknown_${versionFacts.snapshotKey}` : versionFacts.version,
	stableUriPropertyName: standardFacts.stableUriPropertyName,
	resolutionKey: standardFacts.stableUriPropertyName,
	embeddingRefGrammar: 2,
	embeddingModelVersion: embedder.model,
	embeddingEncoding: 'base64',
	embeddingDtype: 'float32',
	embeddingByteOrder: 'little-endian',
	embeddingDims: embedder.dimensions,
});

const writeBaseBlock = ({ standardFacts, versionFacts, embedder, nodeList, edgeList }) => {
	const header = makeHeader({ standardFacts, versionFacts, embedder });
	const { block, nodeCount, edgeCount } = writeBlockText({ header, nodeList, edgeList, requiredSchemaBlockRefIdList: null });
	return { baseBlock: block, nodeCount, edgeCount };
};

module.exports = { writeBaseBlock };
