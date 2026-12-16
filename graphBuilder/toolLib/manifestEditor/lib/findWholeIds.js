'use strict';

// A person may give the first characters of an ID. Gives the whole ones, in the same order.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const wholeIdLength = 64;

const findWholeIds = ({ stores, kind, idList }, callback) => {
	const taskList = new taskListPlus();

	idList.forEach((oneId) => {
		taskList.push((args, next) => {
			const localCallback = (err, wholeId) => next(err, err ? undefined : { wholeIdList: [...args.wholeIdList, wholeId] });
			if (oneId.length === wholeIdLength) {
				localCallback('', oneId);
				return;
			}
			stores.findId({ kind, shortId: oneId }, localCallback);
		});
	});

	pipeRunner(taskList.getList(), { wholeIdList: [] }, (err, args) => callback(err, err ? undefined : args.wholeIdList));
};

module.exports = { findWholeIds };
