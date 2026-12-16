'use strict';

const crypto = require('crypto');
const { cardNameFieldOrder, termCardNameFieldOrder } = require('./hubCard.fields.json');

// Links already made point at these names. The order of the parts never changes.
const signCard = ({ tier, partByName }) =>
	crypto
		.createHash('sha256')
		.update(
			(tier === 'term' ? termCardNameFieldOrder : cardNameFieldOrder)
				.map((partName) => (partByName[partName] === undefined ? '' : partByName[partName]))
				.join('|'),
			'utf8'
		)
		.digest('hex');

const versionSegmentByRule = {
	verbatim: (hubVersion) => hubVersion,
	whitespaceToUnderscore: (hubVersion) => hubVersion.replace(/\s+/g, '_'),
};

const isRightSegment = (versionSegment) => /^[A-Za-z0-9._~-]+$/.test(versionSegment);

module.exports = { signCard, versionSegmentByRule, isRightSegment };
