'use strict';

// Opens the 98 blocks of the gold and every manifest of a database. Opening
// compares each one's hash with its ID.
//
//     node devTools/benchTests/openStored.js --databaseFilePath=PATH

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openStores } = require('../../frameworkLib/stores/stores');
const { blockList } = require('../gold/goldAnswerKey.json');

const { values } = commandLineParser.getParameters();

const openEach = ({ requestList, open }, callback) => {
	const taskList = new taskListPlus();
	requestList.forEach((request) => {
		taskList.push((args, next) => open(request, (err) => next(err, args)));
	});
	pipeRunner(taskList.getList(), {}, callback);
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	console.log(`opening the gold's ${blockList.length} blocks and every manifest`);
	openStores({ databaseFilePath: values.databaseFilePath?.[0] }, (err, stores) => next(err, { ...args, stores }));
});

taskList.push((args, next) => {
	openEach({ requestList: blockList, open: args.stores.getBlock }, (err) => {
		console.log(err || `${blockList.length} blocks fit their IDs`);
		next(err, args);
	});
});

taskList.push((args, next) => {
	args.stores.getManifestList({}, (err, manifestList) => next(err, { ...args, manifestList }));
});

taskList.push((args, next) => {
	openEach({ requestList: args.manifestList, open: args.stores.getManifest }, (err) => {
		console.log(err || `${args.manifestList.length} manifests fit their IDs`);
		next(err, args);
	});
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		console.error(`openStored: ${err}`);
		process.exitCode = 1;
		return;
	}
	args.stores.close();
});
