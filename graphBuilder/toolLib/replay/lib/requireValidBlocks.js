'use strict';

// Every block of a manifest, asked of its validator before a graph is made. Some old blocks are in a format
// that can't be replayed any more, and are refused here.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { findFault } = require('../../../frameworkLib/validators/lib/findFault');
const { validateBlock } = require('../../../frameworkLib/validators/lib/validateBlock');

const requireValidBlocks = ({ stores, memberList }, callback) => {
	const taskList = new taskListPlus();

	memberList.forEach(({ schemaBlockRefId }) => {
		taskList.push((args, next) => {
			stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
				if (err) {
					next(err);
					return;
				}
				const { blockType, blockBuffer, subject } = blockRow;
				const what = `${subject} (${schemaBlockRefId})`;
				next(findFault({ what, validate: validateBlock, request: { blockType, blockBuffer } }), args);
			});
		});
	});

	pipeRunner(taskList.getList(), {}, (err) => callback(err));
};

module.exports = { requireValidBlocks };
