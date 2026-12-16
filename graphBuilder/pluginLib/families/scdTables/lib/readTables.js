'use strict';

// Turns the document into the tables the profile expects, by table number:
//
//     { tableNumber, caption, headingText, lineNumber, noteTextByNumber,
//       rowList: [{ lineNumber, cellByColumnName, mistakeIdList }] }
//
// Whatever it has no rule for goes into faultList, so one run shows every fault of a new release.

const findTables = require('./findTables');
const nameCells = require('./nameCells');
const readRow = require('./readRow');

const listExpectedTableNumbers = ({ classTable, propertyTableList, optionSetList, namespaceTable, notCarriedTableList }) =>
	[classTable, ...propertyTableList, ...optionSetList, namespaceTable, ...notCarriedTableList]
		.filter((table) => table)
		.flatMap(({ definitionTableNumber, termTableNumber, tableNumber }) => [definitionTableNumber, termTableNumber, tableNumber])
		.filter((tableNumber) => tableNumber);

const findRepeated = (itemList) => itemList.filter((item, index) => itemList.indexOf(item) !== index);

// --------------------------------------------------
// ONE TABLE

const readTable = ({ foundTable, tableProfile }) => {
	const { tableNumber, caption, headingText, lineNumber, rowLineList } = foundTable;
	const { columnNameByHeader, knownMistakeList } = tableProfile;
	const lineList = rowLineList.map((rowLine) => ({ ...rowLine, ...readRow(rowLine) }));
	const pickRows = (wantedKind) => lineList.filter(({ rowKind }) => rowKind === wantedKind);

	const headerRowList = pickRows('header');
	const headerList = headerRowList.flatMap(({ cellList }) => cellList);
	const namedRowList = pickRows('data').map((dataRow) =>
		nameCells({ ...dataRow, tableNumber, headerList, columnNameByHeader, knownMistakeList }),
	);
	const noteList = [...pickRows('notes').flatMap((noteRow) => noteRow.noteList), ...foundTable.noteList];

	const where = `line ${lineNumber}: Table ${tableNumber}`;
	const faultList = [
		...lineList.flatMap((line) => line.faultList),
		...(headerRowList.length === 1 ? [] : [`${where} has ${headerRowList.length} header rows`]),
		...headerList.filter((header) => !columnNameByHeader[header]).map((header) => `${where} has an unknown column: ${header}`),
		...findRepeated(headerList.map((header) => columnNameByHeader[header]).filter((columnName) => columnName)).map(
			(columnName) => `${where} has two columns for ${columnName}`,
		),
		...findRepeated(noteList.map(({ noteNumber }) => noteNumber)).map((noteNumber) => `${where} has two notes ${noteNumber}`),
		...namedRowList.flatMap((namedRow) => namedRow.faultList),
	];
	const noteTextByNumber = Object.fromEntries(noteList.map(({ noteNumber, noteText }) => [noteNumber, noteText]));
	const rowList = namedRowList.flatMap(({ row }) => row || []);
	return { table: { tableNumber, caption, headingText, lineNumber, noteTextByNumber, rowList }, faultList };
};

// --------------------------------------------------
// THE DOCUMENT

const findUnusedMistakes = ({ tableList, knownMistakeList }) => {
	const mistakeIdOfRow = new Set(
		tableList.flatMap(({ tableNumber, rowList }) =>
			rowList.flatMap(({ cellByColumnName, mistakeIdList }) =>
				mistakeIdList.map((mistakeId) => `${mistakeId} ${tableNumber} ${Object.values(cellByColumnName)[0]}`),
			),
		),
	);
	return knownMistakeList
		.map(({ mistakeId, tableNumber, rowFirstCell }) => `${mistakeId} ${tableNumber} ${rowFirstCell}`)
		.filter((mistakeText) => !mistakeIdOfRow.has(mistakeText));
};

const readTables = ({ sourceText, tableProfile }) => {
	const expectedNumberList = listExpectedTableNumbers(tableProfile);
	const { tableList: foundTableList, faultList: findingFaultList } = findTables({ sourceText });
	const foundNumberList = foundTableList.map(({ tableNumber }) => tableNumber);

	const readList = foundTableList.map((foundTable) => readTable({ foundTable, tableProfile }));
	const tableList = readList.map(({ table }) => table);
	const faultList = [
		...findingFaultList,
		...expectedNumberList.filter((tableNumber) => !foundNumberList.includes(tableNumber)).map((tableNumber) => `Table ${tableNumber} is missing`),
		...foundNumberList
			.filter((tableNumber) => tableNumber && !expectedNumberList.includes(tableNumber))
			.map((tableNumber) => `Table ${tableNumber} isn't in the profile`),
		...findRepeated(foundNumberList).map((tableNumber) => `Table ${tableNumber} is there twice`),
		...readList.flatMap((read) => read.faultList),
		...findUnusedMistakes({ tableList, knownMistakeList: tableProfile.knownMistakeList }).map(
			(mistakeText) => `known mistake without its row (mistake, table, row): ${mistakeText}`,
		),
	];
	return { tableByNumber: Object.fromEntries(tableList.map((table) => [table.tableNumber, table])), faultList };
};

module.exports = readTables;
