'use strict';

// Loads blocks into an empty graph: first every node, then every edge, each in the manifest's order. A block
// is read once for each, and let go before the next, because the largest take gigabytes.

const crypto = require('crypto');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { getBlockKind } = require('../../../frameworkLib/validators/lib/blockKinds');
const { readBlockText } = require('../../../frameworkLib/validators/lib/blockText/blockText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const nodesPerVectorCall = 5000;
const shownLeftOutCount = 3;

const rootRole = 'DmeStandardRoot';

const ignore = () => {};

// --------------------------------------------------
// WHAT IDENTIFIES AN EDGE: all of it

const hashEdge = ({ edgeType, fromStableId, toStableId, propertyByName }) => {
	const propertyPairList = Object.keys(propertyByName).sort().map((propertyName) => [propertyName, propertyByName[propertyName]]);
	const edgeText = JSON.stringify([edgeType, fromStableId, toStableId, propertyPairList]);
	return crypto.createHash('sha256').update(edgeText).digest('base64');
};

// --------------------------------------------------
// ONE EMBEDDING MODEL IN THE WHOLE GRAPH

// gives { problem } or { model }, undefined while no block has vectors
const checkModel = ({ model, header }) => {
	const { embeddingDims, embeddingModelVersion } = header;
	if (!embeddingDims) {
		return { model };
	}
	if (model && (model.embeddingDims !== embeddingDims || model.embeddingModelVersion !== embeddingModelVersion)) {
		const oneText = `${model.embeddingModelVersion} with ${model.embeddingDims} numbers`;
		return { problem: `its vectors are from ${embeddingModelVersion} with ${embeddingDims} numbers, and an earlier block's from ${oneText}` };
	}
	return { model: { embeddingDims, embeddingModelVersion } };
};

// --------------------------------------------------
// THE NODES OF ONE BLOCK

const loadNodesWithVectors = ({ stores, graphAccess, graphHandle, nodeList, embeddingModelVersion }, callback) => {
	const taskList = new taskListPlus();

	for (let start = 0; start < nodeList.length; start += nodesPerVectorCall) {
		taskList.push((args, next) => {
			const someNodeList = nodeList.slice(start, start + nodesPerVectorCall);
			const vectorIds = new Set(someNodeList.map(({ embeddingRef }) => embeddingRef).filter(Boolean));

			stores.getVectorList({ vectorIdList: [...vectorIds] }, (err, vectorList) => {
				if (err) {
					next(err);
					return;
				}
				const vectorByEmbeddingRef = new Map(vectorList.map(({ vectorId, vectorBuffer }) => [vectorId, vectorBuffer]));
				const request = { graphHandle, nodeList: someNodeList, vectorByEmbeddingRef, embeddingModelVersion };
				graphAccess.loadNodes(request, (loadErr) => next(loadErr, args));
			});
		});
	}

	pipeRunner(taskList.getList(), {}, (err) => callback(err));
};

const loadBlockNodes = ({ stores, graphAccess, graphHandle, schemaBlockRefId, nodeIds, rootList, model }, callback) => {
	stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
		if (err) {
			callback(err);
			return;
		}
		const { blockBuffer, subject } = blockRow;
		const nodeList = [];
		let header;
		readBlockText({
			blockBuffer,
			onHeader: (oneHeader) => {
				header = oneHeader;
			},
			onNode: (oneNode) => {
				if (oneNode.role === rootRole) {
					rootList.push({ stableId: oneNode.stableId, sourceName: oneNode.sourceName });
				}
				nodeIds.add(oneNode.stableId);
				nodeList.push(oneNode);
			},
			onEdge: ignore,
		});

		const checked = checkModel({ model, header });
		if (checked.problem) {
			callback(`${subject}: ${checked.problem}`);
			return;
		}
		const { embeddingModelVersion } = header;
		loadNodesWithVectors({ stores, graphAccess, graphHandle, nodeList, embeddingModelVersion }, (loadErr) => {
			callback(loadErr && `${subject}: ${loadErr}`, { model: checked.model });
		});
	});
};

// --------------------------------------------------
// THE EDGES OF ONE BLOCK

const loadBlockEdges = ({ stores, graphAccess, graphHandle, schemaBlockRefId, nodeIds, edgeHashes, headerByBlockId }, callback) => {
	stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
		if (err) {
			callback(err);
			return;
		}
		const { blockBuffer, subject } = blockRow;
		const edgeList = [];
		readBlockText({
			blockBuffer,
			onHeader: (oneHeader) => headerByBlockId.set(schemaBlockRefId, oneHeader),
			onNode: ignore,
			onEdge: (oneEdge) => {
				edgeList.push(oneEdge);
				if (nodeIds.has(oneEdge.fromStableId) && nodeIds.has(oneEdge.toStableId)) {
					edgeHashes.add(hashEdge(oneEdge));
				}
			},
		});

		graphAccess.loadEdges({ graphHandle, edgeList }, (loadErr, result) => {
			if (loadErr) {
				callback(`${subject}: ${loadErr}`);
				return;
			}
			callback('', { subject, leftOutList: result.leftOutList });
		});
	});
};

// --------------------------------------------------
// ALL THE BLOCKS
// Besides the counts it gives what the records are made from: each block's header, and the standards' roots in
// the order they came.

const loadBlocks = ({ stores, graphAccess, graphHandle, memberList }, callback) => {
	const nodeIds = new Set();
	const edgeHashes = new Set();
	const rootList = [];
	const headerByBlockId = new Map();
	const shared = { stores, graphAccess, graphHandle, nodeIds, edgeHashes, rootList, headerByBlockId };
	const taskList = new taskListPlus();

	// the nodes in other blocks are copies of these
	memberList
		.filter(({ blockType }) => getBlockKind({ blockType }).givesNodesToGraph)
		.forEach(({ schemaBlockRefId }) => {
			taskList.push((args, next) => {
				loadBlockNodes({ ...shared, schemaBlockRefId, model: args.model }, (err, result) => {
					next(err && `${moduleName}: ${err}`, { ...args, ...result });
				});
			});
		});

	memberList.forEach(({ schemaBlockRefId }) => {
		taskList.push((args, next) => {
			loadBlockEdges({ ...shared, schemaBlockRefId }, (err, result) => {
				if (err) {
					next(`${moduleName}: ${err}`);
					return;
				}
				const { subject, leftOutList } = result;
				if (leftOutList.length === 0) {
					next('', args);
					return;
				}
				const leftOut = { subject, count: leftOutList.length, exampleList: leftOutList.slice(0, shownLeftOutCount) };
				next('', { ...args, leftOutList: [...args.leftOutList, leftOut] });
			});
		});
	});

	pipeRunner(taskList.getList(), { leftOutList: [], model: undefined }, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { leftOutList, model } = args;
		callback('', {
			nodeCount: nodeIds.size,
			edgeCount: edgeHashes.size,
			leftOutCount: leftOutList.reduce((total, { count }) => total + count, 0),
			leftOutList,
			...model,
			rootList,
			headerByBlockId,
		});
	});
};

module.exports = { loadBlocks };
