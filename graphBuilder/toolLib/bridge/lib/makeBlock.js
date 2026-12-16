'use strict';

// Makes one relationship block from what was found, or finds that it was made before.
// Gives { block, decisions, decisionBlockHash, keptOlderBlock }.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { writeDecisions } = require('./writeDecisions');
const { copyNodes } = require('./copyNodes');
const { makeEdges } = require('./makeEdges');
const { findOlderBlock } = require('./findOlderBlock');
const { writeRelationshipBlock, describeBlock } = require('./writeRelationshipBlock');

// --------------------------------------------------
// LINKS THAT WERE DECIDED

const makeDecidedBlock = (
	{ stores, pairing, pair, decisionRecordList, linkFacts, preferredBlockRefIdList },
	callback,
) => {
	const { producer } = linkFacts;
	const taskList = new taskListPlus();

	taskList.push((args, next) =>
		next('', { ...args, ...writeDecisions({ pairing, pair, linkFacts, decisionRecordList }) }),
	);

	taskList.push((args, next) => {
		const { error, edgeList } = makeEdges({ decisionRecordList, pair, linkFacts, decisionBlockHash: args.decisionBlockHash });
		if (error) {
			next(error);
			return;
		}
		const touchedIds = new Set(edgeList.flatMap(({ fromStableId, toStableId }) => [fromStableId, toStableId]));
		const copyRequest = { stableIdList: [...touchedIds], pair, getVectorList: stores.getVectorList };
		copyNodes(copyRequest, (err, result) => next(err, { ...args, ...result }));
	});

	taskList.push((args, next) => {
		const writeBlockWith = ({ decisionBlockHash }) => {
			const { error, edgeList } = makeEdges({ decisionRecordList, pair, linkFacts, decisionBlockHash });
			if (error) {
				return { error };
			}
			const { nodeCopyList } = args;
			return { error: '', ...writeRelationshipBlock({ pairing, pair, producer, nodeCopyList, edgeList }) };
		};
		const blockDescription = describeBlock({ pairing, pair, producer });
		const olderRequest = { stores, blockDescription, preferredBlockRefIdList, writeBlockWith };
		findOlderBlock(olderRequest, (err, result) => next(err, { ...args, ...result, writeBlockWith }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { olderBlock, writeBlockWith, decisions, decisionBlockHash } = args;
		if (olderBlock) {
			callback('', { block: olderBlock, keptOlderBlock: true });
			return;
		}
		const { error, block } = writeBlockWith({ decisionBlockHash });
		callback(error, { block, decisions, keptOlderBlock: false });
	});
};

// --------------------------------------------------
// LINKS OF A FAMILY: nothing was decided, and no node is copied

const makeFamilyBlock = ({ pairing, pair, edgeList, linkFacts: { producer } }, callback) => {
	const { block } = writeRelationshipBlock({ pairing, pair, producer, nodeCopyList: [], edgeList });
	callback('', { block, keptOlderBlock: false });
};

const makeBlock = (request, callback) =>
	request.edgeList ? makeFamilyBlock(request, callback) : makeDecidedBlock(request, callback);

module.exports = { makeBlock };
