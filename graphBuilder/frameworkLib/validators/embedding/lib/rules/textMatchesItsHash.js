'use strict';

const crypto = require('crypto');

const rule = ({ structure: { sourceText, textHash } }) => {
	const rightHash = crypto.createHash('sha256').update(sourceText).digest('hex');
	return rightHash === textHash ? [] : [{ detail: `The text gives ${rightHash}.`, where: 'textHash' }];
};

module.exports = rule;
