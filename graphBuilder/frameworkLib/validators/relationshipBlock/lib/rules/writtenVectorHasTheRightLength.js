'use strict';

const { findLengthFault, findNumberFault } = require('../../../lib/vectorFaults');

const rule = ({ header, report }) => {
	const checkLine = ({ line, where }) => {
		if (line.embedding === undefined) {
			return;
		}
		const vectorBuffer = Buffer.from(line.embedding, 'base64');
		const detail =
			findLengthFault({ vectorBuffer, dimensionCount: header.embeddingDims }) || findNumberFault({ vectorBuffer });
		if (detail) {
			report({ detail, where });
		}
	};

	return { checkLine };
};

module.exports = rule;
