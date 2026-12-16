'use strict';

// The application profile's CSV files:
//
//     shapeRowList, profileRowList   [{ sourceFileName, lineNumber, cellByHeader }]
//     namespaceIriByPrefix           the prefixes the terms are written with
//     metadataByName                 what about.csv says of the package

const path = require('path');

const { runAtMost } = require('../../../frameworkLib/runAtMost');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 4;

// --------------------------------------------------
// FAULTS OF A FILE'S HEADER, AND OF NAMES THAT COME TWICE

const findHeaderFaults = ({ sourceFileName, headerList, columnList }) => {
	const unknownList = headerList.filter((header) => !columnList.some(({ columnName }) => columnName === header));
	const missingList = columnList.filter(({ columnName, isOptionalColumn }) => !isOptionalColumn && !headerList.includes(columnName));
	return [
		...unknownList.map((header) => `${sourceFileName}: unknown column ${header}`),
		...missingList.map(({ columnName }) => `${sourceFileName}: no column ${columnName}`),
	];
};

const findRepeatedNames = ({ sourceFileName, entryList }) => {
	const nameList = entryList.map(([name]) => name);
	return nameList
		.filter((name, index) => nameList.indexOf(name) !== index)
		.map((name) => `${sourceFileName}: ${name} is there twice`);
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib, sourceProfile }) =>
	({ sourcePath }, callback) => {
		const { shapeFileName, profileFileNameList, namespaceFileName, metadataFileName } = sourceProfile;
		const sourceFileNameList = [shapeFileName, namespaceFileName, metadataFileName, ...profileFileNameList];
		const itemList = sourceFileNameList.map((sourceFileName) => ({ filePath: path.join(sourcePath, sourceFileName) }));

		runAtMost({ limit: openFileLimit, itemList, worker: pluginLib.readCsv }, (readError, resultList) => {
			if (readError) {
				callback(`${moduleName}: ${readError}`);
				return;
			}
			const [shapeFile, namespaceFile, metadataFile, ...profileFileList] = resultList;

			const listRows = ({ rowList }, sourceFileName) =>
				rowList.map(({ lineNumber, cellByHeader }) => ({ sourceFileName, lineNumber, cellByHeader }));
			const namespaceEntryList = namespaceFile.rowList.map(({ cellList: [prefix, iri] }) => [prefix, iri]);
			// about.csv has no header row: its first line is data too
			const metadataEntryList = [metadataFile.headerList, ...metadataFile.rowList.map(({ cellList }) => cellList)];

			const faultList = [
				...findHeaderFaults({ sourceFileName: shapeFileName, headerList: shapeFile.headerList, columnList: sourceProfile.shapeColumnList }),
				...profileFileList.flatMap(({ headerList }, index) =>
					findHeaderFaults({ sourceFileName: profileFileNameList[index], headerList, columnList: sourceProfile.profileColumnList }),
				),
				...findHeaderFaults({ sourceFileName: namespaceFileName, headerList: namespaceFile.headerList, columnList: sourceProfile.namespaceColumnList }),
				...findRepeatedNames({ sourceFileName: namespaceFileName, entryList: namespaceEntryList }),
				...findRepeatedNames({ sourceFileName: metadataFileName, entryList: metadataEntryList }),
			];
			if (faultList.length) {
				callback(`${moduleName}: ${faultList.join('\n')}`);
				return;
			}

			callback('', {
				parsed: {
					shapeRowList: listRows(shapeFile, shapeFileName),
					profileRowList: profileFileList.flatMap((profileFile, index) => listRows(profileFile, profileFileNameList[index])),
					namespaceIriByPrefix: Object.fromEntries(namespaceEntryList),
					metadataByName: Object.fromEntries(metadataEntryList),
				},
			});
		});
	};

module.exports = moduleFunction({ moduleName });
