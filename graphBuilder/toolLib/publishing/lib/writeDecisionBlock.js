'use strict';

// One decision block into the address file, unless the file holds it already: its row, its assertion rows
// and its no-match rows. The bytes are the identity: a block the file holds is left as it is, whatever pair
// key it was first written under (one text can be a layer's whole set and its only pair block).
//
//     writeDecisionBlock({ addressFile, writer, decisionBlockHash, readBlock }, callback)
//         readBlock(done)  done(err, { pairKey, producerKind, frozenText }): asked only when the file lacks it
//     gives { written }

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { decisionBlockRows } = require('./derivedRows/derivedRows');

const writeDecisionBlock = ({ addressFile, writer, decisionBlockHash, readBlock }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		addressFile.findDecisionBlock({ decisionBlockHash }, (err, { isHeld } = {}) => next(err, { ...args, isHeld }));
	});

	taskList.push((args, next) => {
		if (args.isHeld) {
			next('', args);
			return;
		}
		readBlock((err, { pairKey, producerKind, frozenText } = {}) => {
			if (err) {
				next(err);
				return;
			}
			const row = { decisionSchemaBlockHash: decisionBlockHash, pairKey, producerKind, frozenText };
			writer.writeRecordRow({ tableName: 'decisionSchemaBlocks', row, identityColumnNameList: ['decisionSchemaBlockHash'] }, (writeErr) => {
				const derived = writeErr ? undefined : decisionBlockRows({ decisionBlockHash, decisionBuffer: frozenText });
				next(writeErr || derived.error, { ...args, derived });
			});
		});
	});

	taskList.push((args, next) => {
		if (args.isHeld) {
			next('', args);
			return;
		}
		const { blockFormRow, assertionRowList } = args.derived;
		const request = {
			completenessTableName: 'derivedAssertionSources',
			sourceKind: 'decisionBlock',
			sourceIdentity: decisionBlockHash,
			rowGroupList: [
				{ tableName: 'derivedAssertionBlocks', rowList: [blockFormRow] },
				{ tableName: 'derivedAssertions', rowList: assertionRowList },
			],
		};
		writer.writeDerivedSource(request, (err) => next(err, args));
	});

	taskList.push((args, next) => {
		if (args.isHeld) {
			next('', args);
			return;
		}
		const request = {
			completenessTableName: 'derivedAbstentionSources',
			sourceKind: 'decisionBlockAbstentions',
			sourceIdentity: decisionBlockHash,
			rowGroupList: [{ tableName: 'derivedAbstentionRecords', rowList: args.derived.abstentionRowList }],
		};
		writer.writeDerivedSource(request, (err) => next(err, args));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => callback(err, err ? undefined : { written: !args.isHeld }));
};

module.exports = { writeDecisionBlock };
