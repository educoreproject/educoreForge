'use strict';

// The address of a question's answer. partList must hold everything the judge is shown: two questions
// that differ only in what was left out would share one saved answer. A part that is an object counts
// with the order of its fields.

const { createHash } = require('crypto');

const hashQuestion = ({ rendererVersion, partList }) => {
	const textList = partList.map((part) => (typeof part === 'string' ? part : JSON.stringify(part)));
	return createHash('sha256')
		.update([rendererVersion, ...textList].join('\n'), 'utf8')
		.digest('hex');
};

module.exports = hashQuestion;
