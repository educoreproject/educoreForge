'use strict';

// Every block of a manifest, asked of its validator before a graph is made. Some old blocks are in a format
// that can't be replayed any more, and are refused here.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { describeProblems } = require('../../../frameworkLib/validators/lib/problemList');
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
				validateBlock({ blockType, blockBuffer }, (validateErr, result) => {
					const fault = validateErr || describeProblems(result);
					next(fault && `${subject} (${schemaBlockRefId}): ${fault}`, args);
				});
			});
		});
	});

	pipeRunner(taskList.getList(), {}, (err) => callback(err));
};

module.exports = { requireValidBlocks };
