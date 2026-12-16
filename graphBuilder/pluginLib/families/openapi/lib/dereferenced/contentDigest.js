'use strict';

const crypto = require('crypto');

const isObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);

// JSON with the members of every object in sorted order, so that equal content is equal text.
const canonicalJson = (content) => {
	if (Array.isArray(content)) {
		return `[${content.map(canonicalJson).join(',')}]`;
	}
	if (isObject(content)) {
		const memberTextList = Object.keys(content)
			.sort()
			.map((memberName) => `${JSON.stringify(memberName)}:${canonicalJson(content[memberName])}`);
		return `{${memberTextList.join(',')}}`;
	}
	return JSON.stringify(content);
};

// A copy of a component often has a description of its own, for the place it stands in. So the top one doesn't count.
const contentDigest = ({ shape }) => {
	const { description, ...content } = shape;
	return crypto.createHash('sha256').update(canonicalJson(content)).digest('hex');
};

module.exports = { contentDigest, isObject };
