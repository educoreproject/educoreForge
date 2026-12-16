'use strict';

// The address that a base block points to for the vector of a text.

const crypto = require('crypto');
const { ruleList } = require('../baseBlock/baseBlock.specification.json');

const { hashedPartList, partSeparator } = ruleList.find(
	({ ruleName }) => ruleName === 'vectorPointerMatchesItsText',
).settings;

// vectorIdFor({ embeddingModelVersion, embeddingDims, sourceText })
const vectorIdFor = (partByName) =>
	crypto
		.createHash('sha256')
		.update(hashedPartList.map((partName) => partByName[partName]).join(partSeparator))
		.digest('hex');

module.exports = { vectorIdFor };
