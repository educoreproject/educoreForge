'use strict';

// Is there a block already with these same links?
//
// A block's edges name the decisions they came from, so the same links made again would get a new ID
// for no reason, and every manifest would change. So each older block for this pair is tried: if this
// run's links, written with that block's decision, give that block's ID, the links are the same.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { readWholeBlock } = require('../../../frameworkLib/validators/lib/blockText/blockText');

const putPreferredFirst = ({ olderList, preferredBlockRefIdList }) => {
	const isPreferred = ({ schemaBlockRefId }) => preferredBlockRefIdList.includes(schemaBlockRefId);
	return [...olderList.filter(isPreferred), ...olderList.filter((older) => !isPreferred(older))];
};

// Gives { olderBlock }: a block, or null.
const findOlderBlock = ({ stores, blockDescription, preferredBlockRefIdList, writeBlockWith }, callback) => {
	const tryOne = ({ schemaBlockRefId }, whenTried) => {
		stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
			if (err) {
				whenTried(err);
				return;
			}
			const olderBlock = readWholeBlock({ blockRow });
			const [firstEdge] = olderBlock.edgeList;
			if (!firstEdge) {
				whenTried('', null);
				return;
			}
			const { decisionBlockHash } = firstEdge.propertyByName;
			const { error, block } = writeBlockWith({ decisionBlockHash });
			whenTried(error, block && block.schemaBlockRefId === schemaBlockRefId ? olderBlock : null);
		});
	};

	stores.findRelationshipBlocks(blockDescription, (err, olderList) => {
		if (err) {
			callback(err);
			return;
		}
		const taskList = new taskListPlus();
		putPreferredFirst({ olderList, preferredBlockRefIdList }).forEach((older) => {
			taskList.push((args, next) => {
				if (args.olderBlock) {
					next('', args);
					return;
				}
				tryOne(older, (tryErr, olderBlock) => next(tryErr, { olderBlock }));
			});
		});
		pipeRunner(taskList.getList(), { olderBlock: null }, callback);
	});
};

module.exports = { findOlderBlock };
