'use strict';

// The text of one of the guide's tables as rows: { <column>: cell, …, rowOrdinal }, the first row being 1.
// The cells are parted by tabs. They aren't in quotes, so a quote means that the file was made another way.

const readTable = ({ table, text }) => {
	const { fileName, columnNameList } = table;
	const [headerLine, ...lineList] = text.split('\n').filter((line) => line);
	const cellListList = lineList.map((line) => line.split('\t'));
	const isGood = (line, index) => cellListList[index].length === columnNameList.length && !line.includes('"');

	return {
		rowList: cellListList.map((cellList, index) => ({
			...Object.fromEntries(columnNameList.map((columnName, column) => [columnName, cellList[column]])),
			rowOrdinal: index + 1,
		})),
		faultList: [
			...(headerLine === columnNameList.join('\t') ? [] : [`${fileName} has other columns than ${columnNameList.join(', ')}`]),
			...lineList.flatMap((line, index) =>
				isGood(line, index) ? [] : [`${fileName} row ${index + 1} isn't ${columnNameList.length} cells without quotes`],
			),
		],
	};
};

module.exports = readTable;
