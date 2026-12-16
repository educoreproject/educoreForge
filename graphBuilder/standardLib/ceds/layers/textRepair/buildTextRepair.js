'use strict';

// Builds the textRepair layer: letters that the CEDS ontology file lost, taken from the reference data of
// the CEDS IDS database, a publication of CEDS that has the same option values.

const { tablesFileName, rowsFileName } = require('./repairRules.json');
const readReferenceFiles = require('./lib/readReferenceFiles');
const { findDamagedTexts } = require('./lib/findDamagedTexts');
const makeFindRepair = require('./lib/makeFindRepair');
const makeRepairGraph = require('./lib/makeRepairGraph');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ sourcePathByName, baseIndex, layerIdentity }, callback) => {
		const tablesFilePath = sourcePathByName[tablesFileName];
		const rowsFilePath = sourcePathByName[rowsFileName];

		readReferenceFiles({ readText: pluginLib.readText })({ tablesFilePath, rowsFilePath }, (err, referenceFiles) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			const { propertyCedsIdListByTableName, rowList, skippedInsertCount, rowsSha256 } = referenceFiles;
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
