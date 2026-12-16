'use strict';

// Builds the textRepair layer: letters that the CEDS ontology file lost, taken from the reference data of
// the CEDS IDS database, a publication of CEDS that has the same option values.
//
// The two SQL files have different encodings. Read as UTF-8, the one with the rows would itself lose letters.

const crypto = require('crypto');
const fs = require('fs');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { tablesFileName, rowsFileName, rowsEncoding } = require('./repairRules.json');
const readTableProperties = require('./lib/readTableProperties');
const readReferenceRows = require('./lib/readReferenceRows');
const { findDamagedTexts } = require('./lib/findDamagedTexts');
const makeFindRepair = require('./lib/makeFindRepair');
const makeRepairGraph = require('./lib/makeRepairGraph');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const useOneLineEnd = (text) => text.replaceAll('\r\n', '\n');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ sourcePathByName, baseIndex, layerIdentity }, callback) => {
		const taskList = new taskListPlus();

		taskList.push((args, next) => {
			pluginLib.readText({ filePath: sourcePathByName[tablesFileName] }, (err, result) => {
				next(err, { ...args, propertyCedsIdListByTableName: err ? {} : readTableProperties(useOneLineEnd(result.text)) });
			});
		});

		taskList.push((args, next) => {
			fs.readFile(sourcePathByName[rowsFileName], (readError, fileBuffer) => {
				if (readError) {
					next(readError.message);
					return;
				}
				const rowsText = useOneLineEnd(new TextDecoder(rowsEncoding).decode(fileBuffer));
				const { rowList, skippedInsertCount, faultList } = readReferenceRows(rowsText);
				if (faultList.length > 0) {
					next(`${faultList.length} faults in ${rowsFileName}:\n${faultList.slice(0, 10).join('\n')}`);
					return;
				}
				const rowsSha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');
				next('', { ...args, rowList, skippedInsertCount, rowsSha256 });
			});
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			const { propertyCedsIdListByTableName, rowList, skippedInsertCount, rowsSha256 } = args;
			const { findRepair } = makeFindRepair({ baseIndex, rowList, propertyCedsIdListByTableName });
			const { rootPropertyByName, ...layerGraph } = makeRepairGraph({
				damagedTextList: findDamagedTexts({ baseIndex }),
				findRepair,
				layerIdentity,
				rowsSha256,
			});
			callback('', {
				...layerGraph,
				rootPropertyByName: {
					...rootPropertyByName,
					idsReferenceRowCount: rowList.length,
					idsSkippedDuplicateInsertCount: skippedInsertCount,
				},
			});
		});
	};

module.exports = moduleFunction({ moduleName });
