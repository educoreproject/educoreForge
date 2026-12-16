'use strict';

// Validates a block of any kind with the validator that its kind names.

const { blockKindList } = require('./blockKinds');

const validatorByType = new Map(
	blockKindList.map(({ blockType, validatorName }) => [blockType, require(`../${validatorName}/${validatorName}`)]),
);

const validateBlock = ({ blockType, blockBuffer }, callback) => {
	if (!validatorByType.has(blockType)) {
		callback(`validateBlock: there is no kind of block named ${blockType}`);
		return;
	}
	validatorByType.get(blockType).validate({ blockBuffer }, callback);
};

module.exports = { validateBlock };
