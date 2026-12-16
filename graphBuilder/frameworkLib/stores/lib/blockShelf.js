'use strict';

// Keeps the last three blocks in memory: a source and two targets, so a run that bridges one
// standard after another to the same two reads each of them once. Nobody changes a block on the shelf.

const { readWholeBlock } = require('../../validators/lib/blockText/blockText');

const mostBlocks = 3;

const makeBlockShelf = ({ getBlock }) => {
	// A Map keeps its entries in the order they were put in: the first is the one used longest ago.
	const blockByRefId = new Map();

	const placeLast = (block) => {
		blockByRefId.delete(block.schemaBlockRefId);
		blockByRefId.set(block.schemaBlockRefId, block);
		if (blockByRefId.size > mostBlocks) {
			blockByRefId.delete(blockByRefId.keys().next().value);
		}
	};

	const putBlock = ({ block: { blockBuffer, ...block } }) => placeLast(block);

	const openBlock = ({ schemaBlockRefId }, callback) => {
		const shelvedBlock = blockByRefId.get(schemaBlockRefId);
		if (shelvedBlock) {
			placeLast(shelvedBlock);
			callback('', shelvedBlock);
			return;
		}
		getBlock({ schemaBlockRefId }, (err, blockRow) => {
			if (err) {
				callback(err);
				return;
			}
			const block = readWholeBlock({ blockRow });
			placeLast(block);
			callback('', block);
		});
	};

	const emptyShelf = () => blockByRefId.clear();

	return { openBlock, putBlock, emptyShelf };
};

module.exports = makeBlockShelf;
