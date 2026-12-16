'use strict';

// Reads the two SQL files of the IDS database: which CEDS properties each reference table is for, and the tables' rows.
// They have different encodings. Read as UTF-8, the one with the rows would itself lose letters.

const crypto = require('crypto');
const fs = require('fs');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { faultText } = require('../../../../../frameworkLib/faultText');

const { tablesFileName, rowsFileName, rowsEncoding } = require('../repairRules.json');
const readTableProperties = require('./readTableProperties');
const readReferenceRows = require('./readReferenceRows');

const useOneLineEnd = (text) => text.replaceAll('\r\n', '\n');

const readReferenceFiles =
	({ readText }) =>
	({ tablesFilePath, rowsFilePath }, callback) => {
		const taskList = new taskListPlus();

		taskList.push((args, next) => {
			readText({ filePath: tablesFilePath }, (err, result) => {
				if (err) {
					next(err);
					return;
				}
				const { propertyCedsIdListByTableName, faultList } = readTableProperties(useOneLineEnd(result.text));
				next(faultText({ faultList, where: tablesFileName }), { ...args, propertyCedsIdListByTableName });
			});
		});

		taskList.push((args, next) => {
			fs.readFile(rowsFilePath, (readError, fileBuffer) => {
				if (readError) {
					next(readError.message);
					return;
				}
				const rowsText = useOneLineEnd(new TextDecoder(rowsEncoding).decode(fileBuffer));
				const { rowList, skippedInsertCount, faultList } = readReferenceRows(rowsText);
				const rowsSha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');
				next(faultText({ faultList, where: rowsFileName }), { ...args, rowList, skippedInsertCount, rowsSha256 });
			});
		});

		pipeRunner(taskList.getList(), {}, callback);
	};

module.exports = readReferenceFiles;
