'use strict';

// Everything that touches Docker or Neo4j. What each function takes and gives is in the specification,
// framework/graphAccess.md.

const { createGraph, openGraph } = require('./lib/openGraph');
const { findGraph, findGraphs } = require('./lib/findGraphs');
const { loadNodes } = require('./lib/loadNodes');
const { loadEdges } = require('./lib/loadEdges');
const { makeConstraints, makeSearchIndexes, dropSearchIndexes } = require('./lib/makeIndexes');
const { readStandard } = require('./lib/readStandard');
const { removeContainer } = require('./lib/removeContainer');
const { runDocker } = require('./lib/runDocker');
const { writeRecords } = require('./lib/writeRecords');
const makeUnfinishedGraphs = require('./lib/unfinishedGraphs');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ settings }) => {
		const graphSettings = settings.graph;
		const unfinishedGraphs = makeUnfinishedGraphs();

		// --------------------------------------------------
		// DOCKER COMMANDS ON ONE OF OUR GRAPHS

		// findGraph knows only containers that have our label. The command is then given the container's ID
		const runOnGraph = ({ graphName, work }, callback) => {
			findGraph({ graphName }, (findErr, found) => {
				if (findErr) {
					callback(`${moduleName}: ${findErr}`);
					return;
				}
				work(found.graph, (err) => callback(err && `${moduleName}: ${err}`));
			});
		};

		const removeGraph = ({ graphName }, callback) => {
			const work = ({ containerId, creationId }, workCallback) => {
				removeContainer({ containerId }, (err) => {
					if (!err) {
						unfinishedGraphs.remove({ creationId });
					}
					workCallback(err);
				});
			};
			runOnGraph({ graphName, work }, callback);
		};

		const renameGraph = ({ graphName, newGraphName }, callback) => {
			const work = ({ containerId }, workCallback) => {
				runDocker({ argumentList: ['rename', containerId, newGraphName] }, workCallback);
			};
			runOnGraph({ graphName, work }, callback);
		};

		const stopGraph = ({ graphName }, callback) => {
			const work = ({ containerId }, workCallback) => {
				runDocker({ argumentList: ['stop', containerId] }, workCallback);
			};
			runOnGraph({ graphName, work }, callback);
		};

		const keepGraph = ({ graphHandle }, callback) => {
			unfinishedGraphs.remove({ creationId: graphHandle.creationId });
			callback('');
		};

		const listGraphs = (request, callback) => {
			findGraphs((err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				// the password stays here
				callback('', { graphList: result.graphList.map(({ password, containerId, creationId, ...shownGraph }) => shownGraph) });
			});
		};

		return {
			createGraph: createGraph({ graphSettings, unfinishedGraphs }),
			openGraph: openGraph({ graphSettings }),
			loadNodes,
			loadEdges,
			writeRecords,
			makeConstraints,
			makeSearchIndexes: makeSearchIndexes({ graphSettings }),
			dropSearchIndexes,
			readStandard,
			keepGraph,
			renameGraph,
			removeGraph,
			stopGraph,
			listGraphs,
		};
	};

module.exports = moduleFunction({ moduleName });
