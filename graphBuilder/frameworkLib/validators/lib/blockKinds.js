'use strict';

// The kinds of block, in their order, each with its specification.

const { blockKindList } = require('./blockKinds.json');

const blockKindByType = new Map(
	blockKindList.map((blockKind) => [
		blockKind.blockType,
		{
			...blockKind,
			specification: require(`../${blockKind.validatorName}/${blockKind.validatorName}.specification.json`),
		},
	]),
);

const getBlockKind = ({ blockType }) => blockKindByType.get(blockType);

module.exports = { blockKindList: [...blockKindByType.values()], getBlockKind };
