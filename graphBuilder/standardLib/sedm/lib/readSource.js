'use strict';

// The element sheet and the domain structures:
//
//     elementRowList   [{ lineNumber, cellList }], cells in the order of the profile's columnList
//     structures       the JSON document
//
// Cells are found by position, because the sheet gives two pairs of columns the same names.

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const findHeaderFault = ({ headerList, columnList }) => {
	if (headerList.length !== columnList.length) {
		return `${headerList.length} columns, and the profile has ${columnList.length}`;
	}
	const position = columnList.findIndex(({ columnName }, index) => columnName !== headerList[index]);
	return position === -1 ? '' : `column ${position + 1} is ${headerList[position]}, and the profile has ${columnList[position].columnName}`;
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib, sourceProfile }) =>
	({ sourcePath }, callback) => {
		const { elementFileName, structuresFileName, columnList } = sourceProfile;
		const taskList = new taskListPlus();

		taskList.push((args, next) => {
			pluginLib.readCsv({ filePath: path.join(sourcePath, elementFileName) }, (readError, result) => {
				if (readError) {
					next(`${moduleName}: ${readError}`);
					return;
				}
				const headerFault = findHeaderFault({ headerList: result.headerList, columnList });
				if (headerFault) {
					next(`${moduleName}: ${elementFileName}: ${headerFault}`);
					return;
				}
				const elementRowList = result.rowList.map(({ lineNumber, cellList }) => ({ lineNumber, cellList }));
				next('', { ...args, elementRowList });
			});
		});

		taskList.push((args, next) => {
			pluginLib.readJson({ filePath: path.join(sourcePath, structuresFileName) }, (readError, result) => {
				if (readError) {
					next(`${moduleName}: ${readError}`);
					return;
				}
				next('', { ...args, structures: result.document });
			});
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			const { elementRowList, structures } = args;
			callback('', { parsed: { elementRowList, structures } });
		});
	};

module.exports = moduleFunction({ moduleName });
