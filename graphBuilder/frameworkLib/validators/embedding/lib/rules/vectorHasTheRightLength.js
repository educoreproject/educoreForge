'use strict';

const { findLengthFault } = require('../../../lib/vectorFaults');

const rule = ({ structure: { vectorBase64, embeddingDims } }) => {
	const vectorBuffer = Buffer.from(vectorBase64, 'base64');
	const detail = findLengthFault({ vectorBuffer, dimensionCount: embeddingDims });
	return detail ? [{ detail, where: 'vectorBase64' }] : [];
};

module.exports = rule;
