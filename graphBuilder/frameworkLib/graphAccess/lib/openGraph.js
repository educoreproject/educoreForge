'use strict';

// Opens a graph that exists, and makes a new one. Both give a graphHandle, and are the only places that
// know the password.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { connect } = require('./connect');
const { findGraph } = require('./findGraphs');
const { runDocker } = require('./runDocker');
const { startContainer, nameInUse } = require('./startContainer');
const { waitUntilReady } = require('./waitUntilReady');
const { hostAddress, userName } = require('../containerSettings.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// --------------------------------------------------
// THE HANDLE

const makeGraphHandle = ({ graphName, boltPort, browserPort, password }) => {
	const boltUrl = `bolt://${hostAddress}:${boltPort}`;
	const browserUrl = `http://${hostAddress}:${browserPort}`;
	return { graphName, boltUrl, browserUrl, ...connect({ boltUrl, userName, password }) };
};

const makeReadyHandle = ({ graphName, boltPort, browserPort, password, graphSettings }, callback) => {
	const graphHandle = makeGraphHandle({ graphName, boltPort, browserPort, password });
	const { readyTimeoutSeconds } = graphSettings;

	waitUntilReady({ graphName, runQuery: graphHandle.runQuery, readyTimeoutSeconds }, (err) => {
		if (err) {
			graphHandle.close(() => callback(err));
			return;
		}
		callback('', graphHandle);
	});
};

// --------------------------------------------------
// A NEW GRAPH

const createGraph = ({ graphSettings, unfinishedGraphs, removeGraph }) => ({ graphName, manifestId }, callback) => {
	const createdAt = new Date().toISOString();
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		unfinishedGraphs.add({ graphName, createdAt });

		startContainer({ graphName, manifestId, createdAt, graphSettings }, (err, container) => {
			if (err) {
				unfinishedGraphs.removeTry({ graphName, createdAt });
				next(err === nameInUse ? nameInUse : `${moduleName}: ${err}`);
				return;
			}
			next('', { ...args, container });
		});
	});

	taskList.push((args, next) => {
		makeReadyHandle({ graphName, ...args.container, graphSettings }, (err, graphHandle) => {
			if (err) {
				removeGraph({ graphName }, (removeErr) => {
					next(`${moduleName}: ${err}${removeErr ? `. And it couldn't be removed: ${removeErr}` : ''}`);
				});
				return;
			}
			next('', { ...args, graphHandle });
		});
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		callback(err, err ? undefined : args.graphHandle);
	});
};

// --------------------------------------------------
// ONE THAT EXISTS

const openGraph = ({ graphSettings }) => ({ graphName }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		findGraph({ graphName }, (err, result) => next(err, { ...args, ...result }));
	});

	taskList.push((args, next) => {
		if (args.graph.isRunning) {
			next('', args);
			return;
		}
		runDocker({ argumentList: ['start', graphName] }, (err) => next(err, args));
	});

	taskList.push((args, next) => {
		makeReadyHandle({ ...args.graph, graphSettings }, (err, graphHandle) => next(err, { ...args, graphHandle }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		callback('', { ...args.graphHandle, wasStopped: !args.graph.isRunning });
	});
};

module.exports = { createGraph, openGraph };
