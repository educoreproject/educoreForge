'use strict';

// What the specification file says: [{ statementKey, statement }]. It reads the file itself, not with
// the forge's reader, so that a mistake of that reader shows.

const sheet = require('./sheetStatements');

const { columnList, lineEnd, columnLine, titleEnd, objectPathOf, parentPathOf, relativePathOf, findContainerPaths } = sheet;
const columnPositionOf = (name) => columnList.findIndex(({ columnName }) => columnName === name);
const xpathPosition = columnPositionOf('XPath');
const descriptionPosition = columnPositionOf('Description');
const formatPosition = columnPositionOf('Format');

// One pair of quotes around a cell is the spreadsheet's, and no part of the text.
const readDescription = (cellText) => {
	const quoted = cellText.match(/^"([^]*)"$/);
	const text = (quoted ? quoted[1] : cellText).trim();
	return { description: text || undefined, descriptionQuoted: Boolean(quoted) };
};

// What a row says of its place, and the list of allowed values: a Format in quotes is one.
const sayBelonging = ({ cellList, description }) => {
	const xpath = cellList[xpathPosition];
	const [, allowedText] = cellList[formatPosition].match(/^"([^]*)"$/) || [];
	return [
		sheet.sayField({ xpath, objectPath: objectPathOf(xpath) }),
		sheet.sayAsked({ xpath, description, name: cellList[columnPositionOf('Name')], relativePath: relativePathOf(xpath) }),
		...(allowedText === undefined ? [] : [sheet.sayAllowed({ xpath, codeValueList: allowedText.split(', ') })]),
	];
};

const listSourceStatements = ({ text, fileName }) => {
	const lineList = text.split(lineEnd).map((line, index) => ({ line, lineNumber: index + 1 }));

	const rowList = lineList
		.filter(({ line }) => line !== columnLine)
		.map(({ line, lineNumber }) => ({ lineNumber, cellList: line.split('\t') }))
		.filter(({ cellList }) => cellList.length === columnList.length)
		.map((row) => ({ ...row, ...readDescription(row.cellList[descriptionPosition]) }));

	// A title stands above the rows of its object.
	const tableList = lineList
		.filter(({ line }) => line.endsWith(titleEnd) && !line.includes('\t'))
		.map(({ line, lineNumber }) => {
			const firstRow = rowList.find((row) => row.lineNumber > lineNumber);
			return { title: line, lineNumber, objectPath: firstRow ? objectPathOf(firstRow.cellList[xpathPosition]) : '' };
		});

	const xpathList = rowList.map(({ cellList }) => cellList[xpathPosition]);
	const containerPaths = findContainerPaths(xpathList);
	const isInsideElement = (xpath) => parentPathOf(xpath) !== objectPathOf(xpath);
	const childPathList = [...containerPaths, ...xpathList.filter(isInsideElement)];
	return [
		sheet.sayFile({ fileName, text }),
		...tableList.map(sheet.sayTable),
		...rowList.map(sheet.sayRow),
		...rowList.flatMap(sayBelonging),
		...childPathList.map((path) => sheet.sayChild({ path, parentPath: parentPathOf(path) })),
		...[...containerPaths].map((path) => ({ statementKey: `container|${path}`, statement: { omittedKind: 'container' } })),
	];
};

module.exports = { listSourceStatements };
