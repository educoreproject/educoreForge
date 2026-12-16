'use strict';

const crypto = require('crypto');

// The members and their positions, and nothing else, decide the ID.
const manifestIdFor = ({ memberList }) =>
	crypto
		.createHash('sha256')
		.update(
			memberList
				.map(({ schemaBlockRefId, position }) => `${schemaBlockRefId}:${position}`)
				.sort()
				.join('\n'),
		)
		.digest('hex');

module.exports = { manifestIdFor };
