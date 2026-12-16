'use strict';

// Reads the list of what SIF's RefId fields refer to: parseRefIdMap({ text, sourceFileName }) gives
// { fault, tableTitleByRefIdName }.
//
// The list was made by hand, for names that don't say which object they mean. It names an object by
// the title of its table. Some names are in it twice; they must then say the same.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	const parseRefIdMap = ({ text, sourceFileName }) => {
		const [columnLine, ...lineList] = text.trimEnd().split('\n');
		const columnNameList = columnLine.split('\t');
		const refIdColumn = columnNameList.indexOf('refIdProperty');
		const tableColumn = columnNameList.indexOf('resolvedTable');
		const tableTitleByRefIdName = {};

		for (const line of lineList) {
			const cellList = line.split('\t');
			const refIdName = cellList[refIdColumn];
			const tableTitle = cellList[tableColumn];
			if (!refIdName || !tableTitle) {
				return { fault: `${sourceFileName}: no refIdProperty or no resolvedTable in: ${line}` };
			}
			const earlierTitle = tableTitleByRefIdName[refIdName];
			if (earlierTitle && earlierTitle !== tableTitle) {
				return { fault: `${sourceFileName}: ${refIdName} refers to ${earlierTitle} and to ${tableTitle}` };
			}
			tableTitleByRefIdName[refIdName] = tableTitle;
		}

		return { fault: '', tableTitleByRefIdName };
	};

	return { parseRefIdMap };
};

module.exports = moduleFunction({ moduleName });
