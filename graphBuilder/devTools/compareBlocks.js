'use strict';

// Shows what only one of two blocks has. The first tool to reach for when an ID is wrong.
//
//     node --max-old-space-size=14000 devTools/compareBlocks.js --databaseFilePath=PATH --firstBlockId=ID --secondBlockId=ID
//
// --shownCount=N shows N of each kind of difference instead of 10.

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openStores } = require('../frameworkLib/stores/stores');
const { showDifference } = require('./lib/showDifference');

const { values } = commandLineParser.getParameters();
const { databaseFilePath = [], firstBlockId = [], secondBlockId = [], shownCount = ['10'] } = values;

const taskList = new taskListPlus();

taskList.push((args, next) => {
	const isComplete = databaseFilePath[0] && firstBlockId[0] && secondBlockId[0];
	next(isComplete ? '' : 'give --databaseFilePath, --firstBlockId and --secondBlockId', args);
});

taskList.push((args, next) => {
	openStores({ databaseFilePath: databaseFilePath[0] }, (err, stores) => next(err, { ...args, stores }));
});

taskList.push((args, next) => {
	args.stores.getBlock({ schemaBlockRefId: firstBlockId[0] }, (err, firstRow) => next(err, { ...args, firstRow }));
});

taskList.push((args, next) => {
	args.stores.getBlock({ schemaBlockRefId: secondBlockId[0] }, (err, secondRow) => next(err, { ...args, secondRow }));
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		console.error(`compareBlocks: ${err}`);
		process.exitCode = 1;
		return;
	}
	const { isSame, lineList } = showDifference({
		firstName: 'first',
		secondName: 'second',
		firstBuffer: args.firstRow.blockBuffer,
		secondBuffer: args.secondRow.blockBuffer,
		shownCount: Number(shownCount[0]),
	});
	console.log(isSame ? 'the same block' : lineList.join('\n'));
	args.stores.close();
});
