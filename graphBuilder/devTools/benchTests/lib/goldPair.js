'use strict';

// Finds and opens what the gold has for two standards: their base blocks, and each relationship block between
// them with its saved decisions. It only reads.

const Database = require('better-sqlite3');

const { blockList: goldBlockList } = require('../../gold/goldAnswerKey.json');
const { openStores } = require('../../../frameworkLib/stores/stores');
const { readWholeBlock } = require('../../../frameworkLib/validators/lib/blockText/blockText');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const findGoldBase = ({ standardKey }) =>
	goldBlockList.find(
		({ blockType, subject }) =>
			blockType === 'standardBase' && subject.startsWith(`${standardKey}@`),
	);

const findGoldLayer = ({ standardKey, layerKey }) =>
	goldBlockList.find(
		({ blockType, subject }) =>
			blockType === 'layer' && subject.startsWith(`${standardKey}@`) && subject.includes(`_layer_${layerKey}@`),
	);

const findGoldRelationshipList = ({ sourceKey, targetKey }) =>
	goldBlockList.filter(
		({ blockType, subject }) =>
			blockType === 'relationship' &&
			subject.startsWith(`${targetKey}@`) &&
			subject.includes(`_rel_${sourceKey}@`),
	);

const readDecisions = ({ databaseFilePath, decisionBlockHash }) => {
	const database = new Database(databaseFilePath, { readonly: true });
	const row = database
		.prepare('SELECT CAST(frozenText AS BLOB) AS textBuffer FROM decisionBlocks WHERE decisionBlockHash = ?')
		.get(decisionBlockHash);
	database.close();
	return JSON.parse(row.textBuffer.toString('utf8'));
};

const makeVectorReader = ({ databaseFilePath }) => {
	const database = new Database(databaseFilePath, { readonly: true });
	const readVector = database.prepare('SELECT vectorId, vector AS vectorBuffer FROM vectors WHERE vectorId = ?');
	return ({ vectorIdList }, callback) =>
		callback('', vectorIdList.map((vectorId) => readVector.get(vectorId)).filter(Boolean));
};

const openGoldPair = ({ databaseFilePath, sourceKey, targetKey }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		openStores({ databaseFilePath }, (err, stores) => next(err, { ...args, stores }));
	});

	const openBlock = ({ stores, schemaBlockRefId }, whenOpen) => {
		stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
			whenOpen(err, err ? undefined : readWholeBlock({ blockRow }));
		});
	};

	taskList.push((args, next) => {
		const { schemaBlockRefId } = findGoldBase({ standardKey: sourceKey });
		openBlock({ ...args, schemaBlockRefId }, (err, sourceBlock) => next(err, { ...args, sourceBlock }));
	});

	taskList.push((args, next) => {
		const { schemaBlockRefId } = findGoldBase({ standardKey: targetKey });
		openBlock({ ...args, schemaBlockRefId }, (err, targetBlock) => next(err, { ...args, targetBlock }));
	});

	findGoldRelationshipList({ sourceKey, targetKey }).forEach(({ schemaBlockRefId }) => {
		taskList.push((args, next) => {
			openBlock({ ...args, schemaBlockRefId }, (err, block) => {
				if (err) {
					next(err);
					return;
				}
				const { decisionBlockHash } = block.edgeList[0].propertyByName;
				const decisions = decisionBlockHash && readDecisions({ databaseFilePath, decisionBlockHash });
				next('', { ...args, goldLinkList: [...args.goldLinkList, { block, decisions }] });
			});
		});
	});

	pipeRunner(taskList.getList(), { goldLinkList: [] }, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', args);
	});
};

module.exports = { openGoldPair, makeVectorReader, findGoldBase, findGoldLayer, findGoldRelationshipList };
