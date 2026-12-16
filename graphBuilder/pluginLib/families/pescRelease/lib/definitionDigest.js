'use strict';

// A digest of what a definition says, the same wherever the definition stands. Two releases that
// carry the same definition carry the same digest.

const crypto = require('crypto');

// where it stands in its file, and the comments around it, are not what it says
const omittedNameList = ['documentPosition', 'precedingCommentValues'];

const canonicalForm = (value) => {
	if (typeof value === 'string') {
		return value.trim();
	}
	if (Array.isArray(value)) {
		return value.map(canonicalForm);
	}
	if (value === null || typeof value !== 'object') {
		return value;
	}
	const nameList = Object.keys(value).filter((name) => !omittedNameList.includes(name));
	return Object.fromEntries(nameList.sort().map((name) => [name, canonicalForm(value[name])]));
};

const definitionDigest = (described) =>
	crypto.createHash('sha256').update(JSON.stringify(canonicalForm(described))).digest('hex');

module.exports = { definitionDigest };
