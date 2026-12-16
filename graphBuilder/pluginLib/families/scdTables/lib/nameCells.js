'use strict';

// Gives each cell of a data row the name of its column, and marks the row with the publisher's
// known mistakes.
//
// A row that lacks cells, or has an empty one, can be read only if the profile lists that as a
// known mistake of exactly that row. A missing cell gets no name; an empty one stays empty text.

const nameCells = ({ tableNumber, lineNumber, headerList, cellList, columnNameByHeader, knownMistakeList }) => {
	const mistakeList = knownMistakeList.filter(
		(mistake) => mistake.tableNumber === tableNumber && mistake.rowFirstCell === cellList[0],
	);
	const missingHeaderList = mistakeList.flatMap((mistake) => mistake.missingHeaderList || []);
	const emptyHeaderList = mistakeList.flatMap((mistake) => mistake.emptyHeaderList || []);
	const presentHeaderList = headerList.filter((header) => !missingHeaderList.includes(header));
	const where = `line ${lineNumber}: Table ${tableNumber}, row ${cellList[0]}`;

	if (presentHeaderList.length !== cellList.length) {
		return { faultList: [`${where}: ${cellList.length} cells for ${presentHeaderList.length} columns`] };
	}
	return {
		row: {
			lineNumber,
			cellByColumnName: Object.fromEntries(
				presentHeaderList.map((header, index) => [columnNameByHeader[header], cellList[index]]),
			),
			mistakeIdList: [...new Set(mistakeList.map(({ mistakeId }) => mistakeId))],
		},
		faultList: [
			...presentHeaderList
				.filter((header, index) => cellList[index] === '' && !emptyHeaderList.includes(header))
				.map((header) => `${where}: the cell ${header} is empty`),
			...presentHeaderList
				.filter((header, index) => cellList[index] !== '' && emptyHeaderList.includes(header))
				.map((header) => `${where}: the cell ${header} isn't empty any more; take it off the known mistakes`),
		],
	};
};

module.exports = nameCells;
