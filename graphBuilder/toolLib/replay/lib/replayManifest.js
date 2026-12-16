'use strict';

// Makes a graph from a saved manifest. If any step fails, there is no graph.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { requireValidBlocks } = require('./requireValidBlocks');
const { loadBlocks } = require('./loadBlocks');
const { writeRecords } = require('./writeRecords/writeRecords');
const { validate } = require('../../../frameworkLib/validators/graph/graph');
const { makeNamedGraph } = require('./makeNamedGraph');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const countCypher = `
	CALL () { MATCH (n) RETURN count(n) AS nodeCount }
	CALL () { MATCH ()-[r]->() RETURN count(r) AS edgeCount }
	RETURN nodeCount, edgeCount`;

const describeProblems = ({ problemList }) =>
	problemList.map(({ message, count, exampleList }) => `\n    ${message}: ${count}, such as ${exampleList.slice(0, 3).join(', ')}`).join('');

const replayManifest = ({ stores, callPlugin, graphAccess, settings }) => ({ manifestId }, callback) => {
	const { xLog } = process.global;
	const taskList = new taskListPlus();
	const secondsByStep = {};

	// the step that makes the graph leaves it here, for the failure of a later one
	let madeGraphHandle;

	const addStep = (stepName, work) => {
		taskList.push((args, next) => {
			const startedAt = Date.now();
			work(args, (err, result) => {
				secondsByStep[stepName] = (Date.now() - startedAt) / 1000;
				if (err) {
					next(`${moduleName}: ${stepName}: ${err}`);
					return;
				}
				xLog.status(`${moduleName}: ${stepName}, ${secondsByStep[stepName]} s`);
				next('', { ...args, ...result });
			});
		});
	};

	// --------------------------------------------------
	// AN EMPTY GRAPH

	addStep('read the manifest', (args, next) => {
		stores.getManifest({ manifestId }, (err, manifest) => next(err, { manifest }));
	});

	addStep('validate the blocks', ({ manifest }, next) => {
		requireValidBlocks({ stores, memberList: manifest.memberList }, next);
	});

	addStep('make an empty graph', ({ manifest }, next) => {
		makeNamedGraph({ graphAccess, manifest }, (err, graphHandle) => {
			madeGraphHandle = graphHandle;
			next(err, { graphHandle });
		});
	});

	addStep('make the uniqueness rules', ({ graphHandle }, next) => {
		graphAccess.makeConstraints({ graphHandle }, next);
	});

	// --------------------------------------------------
	// WHAT THE BLOCKS HAVE

	addStep('load the blocks', ({ graphHandle, manifest }, next) => {
		loadBlocks({ stores, graphAccess, graphHandle, memberList: manifest.memberList }, (err, loaded) => next(err, { loaded }));
	});

	addStep('make the search indexes', ({ graphHandle, loaded: { embeddingDims } }, next) => {
		graphAccess.makeSearchIndexes({ graphHandle, graphName: graphHandle.graphName, embeddingDims }, next);
	});

	addStep('count the graph', ({ graphHandle, loaded: { nodeCount, edgeCount } }, next) => {
		graphHandle.runQuery({ cypher: countCypher, readOnly: true }, (err, result) => {
			if (err) {
				next(err);
				return;
			}
			const [counted] = result.rowList;
			const isRight = counted.nodeCount === nodeCount && counted.edgeCount === edgeCount;
			const inBlocks = `${nodeCount} nodes and ${edgeCount} edges`;
			next(isRight ? '' : `the blocks have ${inBlocks}, and the graph has ${counted.nodeCount} and ${counted.edgeCount}`);
		});
	});

	// --------------------------------------------------
	// WHAT THE GRAPH SAYS OF ITSELF

	addStep('write the records', ({ graphHandle, manifest, loaded, vectorIndexNameList }, next) => {
		const request = { graphHandle, manifest, loaded, vectorIndexNameList };
		writeRecords({ stores, callPlugin, graphAccess, settings })(request, next);
	});

	addStep('validate the graph', ({ graphHandle }, next) => {
		validate({ graphHandle }, (err, result) => {
			if (err) {
				next(err);
				return;
			}
			result.skippedList.forEach(({ message }) => xLog.status(`${moduleName}: a rule couldn't be tried: ${message}`));
			const isWrong = result.problemList.length > 0;
			next(isWrong ? `the graph is wrong:${describeProblems(result)}` : '');
		});
	});

	// --------------------------------------------------
	// KEEP IT

	addStep('keep the graph', ({ graphHandle }, next) => {
		graphAccess.keepGraph({ graphHandle }, next);
	});

	const giveUp = (err) => {
		if (!madeGraphHandle) {
			callback(err);
			return;
		}
		madeGraphHandle.close(() => {
			graphAccess.removeGraph({ graphName: madeGraphHandle.graphName }, (removeErr) => {
				callback(removeErr ? `${err}. And the graph couldn't be removed: ${removeErr}` : err);
			});
		});
	};

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			giveUp(err);
			return;
		}
		const { graphHandle, manifest, loaded } = args;
		const { nodeCount, edgeCount, leftOutCount, leftOutList } = loaded;
		const { graphName, boltUrl, browserUrl } = graphHandle;
		graphHandle.close((closeErr) => {
			if (closeErr) {
				callback(`${moduleName}: the graph ${graphName} is there, but: ${closeErr}`);
				return;
			}
			const counts = { nodeCount, edgeCount, leftOutCount, leftOutList };
			callback('', { graphName, boltUrl, browserUrl, manifestId: manifest.manifestId, ...counts, secondsByStep });
		});
	});
};

module.exports = { replayManifest };
