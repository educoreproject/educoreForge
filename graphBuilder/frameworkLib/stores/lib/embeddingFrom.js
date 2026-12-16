'use strict';

const { sha256 } = require('./sha256');

// A vector and its text in the shape that the embedding validator reads.
const embeddingFrom = ({ embeddingModelVersion, embeddingDims, sourceText, vectorBuffer }) => ({
	embeddingModelVersion,
	embeddingDims,
	textHash: sha256(sourceText),
	sourceText,
	vectorBase64: vectorBuffer.toString('base64'),
});

module.exports = { embeddingFrom };
