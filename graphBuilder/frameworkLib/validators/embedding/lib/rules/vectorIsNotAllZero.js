'use strict';

const { readNumbers } = require('../../../lib/vectorFaults');

const rule = ({ structure: { vectorBase64 } }) => {
	const numberList = readNumbers({ vectorBuffer: Buffer.from(vectorBase64, 'base64') });
	return numberList.every((number) => number === 0) ? [{ where: 'vectorBase64' }] : [];
};

module.exports = rule;
