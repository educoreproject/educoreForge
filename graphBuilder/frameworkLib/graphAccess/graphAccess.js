'use strict';

// Everything that touches Docker or Neo4j. What each function takes and gives is in the specification,
// framework/graphAccess.md.

const { createGraph, openGraph } = require('./lib/openGraph');
const { findGraph, findGraphs } = require('./lib/findGraphs');
const { loadNodes } = require('./lib/loadNodes');
const { loadEdges } = require('./lib/loadEdges');
const { makeConstraints, makeSearchIndexes, dropSearchIndexes } = require('./lib/makeIndexes');
const { readStandard } = require('./lib/readStandard');
const { runDocker } = require('./lib/runDocker');
const makeUnfinishedGraphs = require('./lib/unfinishedGraphs');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ settings }) => {
		const graphSettings = settings.graph;
		const unfinishedGraphs = makeUnfinishedGraphs();

		// --------------------------------------------------
		// DOCKER COMMANDS ON ONE OF OUR GRAPHS

		// findGraph first: it knows only ours
		const runOnGraph = ({ graphName, argumentList }, callback) => {
			findGraph({ graphName }, (findErr) => {
				if (findErr) {
					callback(`${moduleName}: ${findErr}`);
					return;
				}
				runDocker({ argumentList }, (err) => callback(err && `${moduleName}: ${err}`));
			});
		};

		const removeGraph = ({ graphName }, callback) => {
			// without --volumes its data would stay on the disk with no owner
			runOnGraph({ graphName, argumentList: ['rm', '--force', '--volumes', graphName] }, (err) => {
				if (!err) {
					unfinishedGraphs.removeGraph({ graphName });
				}
				callback(err);
			});
		};

		const renameGraph = ({ graphName, newGraphName }, callback) => {
			runOnGraph({ graphName, argumentList: ['rename', graphName, newGraphName] }, callback);
		};

		const keepGraph = ({ graphHandle }, callback) => {
			unfinishedGraphs.removeGraph({ graphName: graphHandle.graphName });
			callback('');
		};

		const listGraphs = (request, callback) => {
			findGraphs((err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				// the password stays here
				callback('', { graphList: result.graphList.map(({ password, ...shownGraph }) => shownGraph) });
			});
		};

		return {
			createGraph: createGraph({ graphSettings, unfinishedGraphs, removeGraph }),
			openGraph: openGraph({ graphSettings }),
			loadNodes,
			loadEdges,
			makeConstraints,
			makeSearchIndexes: makeSearchIndexes({ graphSettings }),
			dropSearchIndexes,
			readStandard,
			keepGraph,
			renameGraph,
			removeGraph,
			listGraphs,
		};
	};

module.exports = moduleFunction({ moduleName });
