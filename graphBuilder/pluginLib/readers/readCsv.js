'use strict';

// Reads a CSV file with a header row: { headerList, rowList: [{ lineNumber, cellList, cellByHeader }] }
//
// A publisher may give two columns one name. Those are not in cellByHeader, because the name doesn't
// say which is meant; they are read from cellList, by position.

const parseCsv = require('./lib/parseCsv');
const readText = require('./readText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const findFault = ({ err, recordList }) => {
	if (err) {
		return err;
	}
	if (recordList.length === 0) {
		return 'the file is empty';
	}
	const [{ cellList: headerList }, ...rowRecordList] = recordList;
	const raggedRecord = rowRecordList.find(({ cellList }) => cellList.length !== headerList.length);
	return raggedRecord
		? `line ${raggedRecord.lineNumber}: ${raggedRecord.cellList.length} cells for ${headerList.length} columns`
		: '';
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ filePath }, callback) => {
		readText({ filePath }, (readError, result) => {
			if (readError) {
				callback(`${moduleName}: ${readError}`);
				return;
			}
			const csv = parseCsv({ csvText: result.text });
			const fault = findFault(csv);
			if (fault) {
				callback(`${moduleName}: ${filePath}: ${fault}`);
				return;
			}
			const [{ cellList: headerList }, ...rowRecordList] = csv.recordList;
			const namedColumnList = headerList
				.map((header, position) => ({ header, position }))
				.filter(({ header }) => headerList.indexOf(header) === headerList.lastIndexOf(header));
			const rowList = rowRecordList.map(({ lineNumber, cellList }) => ({
				lineNumber,
				cellList,
				cellByHeader: Object.fromEntries(namedColumnList.map(({ header, position }) => [header, cellList[position]])),
			}));
			callback('', { headerList, rowList });
		});
	};

module.exports = moduleFunction({ moduleName });
