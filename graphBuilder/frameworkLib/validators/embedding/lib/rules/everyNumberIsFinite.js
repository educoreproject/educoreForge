'use strict';

const { findNumberFault } = require('../../../lib/vectorFaults');

const rule = ({ structure: { vectorBase64 } }) => {
	const detail = findNumberFault({ vectorBuffer: Buffer.from(vectorBase64, 'base64') });
	return detail ? [{ detail, where: 'vectorBase64' }] : [];
};

module.exports = rule;
