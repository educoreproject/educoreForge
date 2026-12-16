'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../runAtMost');
const { checkEqual, finish } = require('../../test/testKit');

const taskList = new taskListPlus();

// --------------------------------------------------
// LATER ITEMS FINISH FIRST

taskList.push((args, next) => {
	let openCount = 0;
	let mostOpen = 0;
	const worker = (milliseconds, callback) => {
		openCount += 1;
		mostOpen = Math.max(mostOpen, openCount);
		setTimeout(() => {
			openCount -= 1;
			callback('', milliseconds * 2);
		}, milliseconds);
	};
	runAtMost({ limit: 3, itemList: [40, 30, 20, 10, 5], worker }, (err, resultList) => {
		checkEqual('no error', err, '');
		checkEqual('results in the order of the list', resultList, [80, 60, 40, 20, 10]);
		checkEqual('three at once, and no more', mostOpen, 3);
		next('', args);
	});
});

// --------------------------------------------------
// AN ERROR

taskList.push((args, next) => {
	const startedList = [];
	const worker = (item, callback) => {
		startedList.push(item);
		setTimeout(() => callback(item === 'bad' ? 'it broke' : '', item), item === 'slow' ? 30 : 5);
	};
	runAtMost({ limit: 2, itemList: ['slow', 'bad', 'never'], worker }, (err, resultList) => {
		checkEqual('the error', err, 'it broke');
		checkEqual('nothing new was started', startedList, ['slow', 'bad']);
		checkEqual('the open one was waited for', resultList[0], 'slow');
		next('', args);
	});
});

// --------------------------------------------------
// WORKERS THAT ANSWER AT ONCE, AND AN EMPTY LIST

taskList.push((args, next) => {
	const itemList = Array.from({ length: 100000 }, (unused, index) => index);
	const worker = (item, callback) => callback('', item);
	runAtMost({ limit: 4, itemList, worker }, (err, resultList) => {
		checkEqual('a long list', [err, resultList.length, resultList[99999]], ['', 100000, 99999]);
		next('', args);
	});
});

taskList.push((args, next) => {
	let callCount = 0;
	runAtMost({ limit: 4, itemList: [], worker: () => {} }, (err, resultList) => {
		callCount += 1;
		checkEqual('an empty list', [err, resultList, callCount], ['', [], 1]);
		next('', args);
	});
});

taskList.push((args, next) => {
	[undefined, 0, 1.5, '4'].forEach((limit) =>
		runAtMost({ limit, itemList: ['a'], worker: (item, callback) => callback('', item) }, (err) =>
			checkEqual(`limit ${limit}`, err, `runAtMost: limit must be a whole number, 1 or more, and is ${limit}`),
		),
	);
	next('', args);
});

pipeRunner(taskList.getList(), {}, finish);
