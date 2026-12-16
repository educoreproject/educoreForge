'use strict';

// A relationship block carries its own copy of every node that its links touch, with the node's
// vector in it, so that nobody needs the base blocks to read it.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const copyNodes = ({ stableIdList, pair, getVectorList }, callback) => {
	const { source, target } = pair;
	const pairLabel = `BridgedRelation_${source.standardKey.toUpperCase()}_${target.standardKey.toUpperCase()}`;
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		const nodeList = stableIdList.map(
			(stableId) => source.block.nodeByStableId.get(stableId) || target.block.nodeByStableId.get(stableId),
		);
		next('', { ...args, nodeList });
	});

	taskList.push((args, next) => {
		const vectorIds = new Set(args.nodeList.map(({ embeddingRef }) => embeddingRef).filter(Boolean));
		getVectorList({ vectorIdList: [...vectorIds] }, (err, vectorList) => next(err, { ...args, vectorList }));
	});

	taskList.push((args, next) => {
		const bufferByVectorId = new Map(
			args.vectorList.map(({ vectorId, vectorBuffer }) => [vectorId, vectorBuffer]),
		);
		const nodeCopyList = args.nodeList.map(({ embeddingRef, ...node }) => ({
			...node,
			labels: [...node.labels, pairLabel],
			...(embeddingRef && { vectorBuffer: bufferByVectorId.get(embeddingRef) }),
		}));
		next('', { ...args, nodeCopyList });
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', { nodeCopyList: args.nodeCopyList });
	});
};

module.exports = { copyNodes };
