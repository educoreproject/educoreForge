'use strict';

// Writes the specification file again from the graph, and gives { statementList, rebuiltText }.
//
// The fields know their lines. A table's title is two lines above its first field, the column names
// one line above, and every other line is empty.

const { propertyNameListByLabel } = require('./derivedNames.json');
const { listEdgeStatements } = require('./listEdgeStatements');
const { listUnreadNodeProperties, sayUnread } = require('./listUnread');
const sheet = require('./sheetStatements');

const { columnList, lineEnd, columnLine, titleEnd, objectPathOf, findContainerPaths } = sheet;

const ownRoleList = ['DmeStandardRoot', 'DmeEmbedText'];
const readNameListByLabel = {
	Sif260928Object: ['tableTitleName'],
	Sif260928Field: [...columnList.map(({ propertyName }) => propertyName), 'sourceLineNumber', 'description', 'descriptionQuoted'],
};

const findLabel = (labels) => labels.find((label) => propertyNameListByLabel[label]);

const listGraphStatements = ({ nodeList, edgeList, stableUriPropertyName, fileName }) => {
	const ownIds = new Set(nodeList.filter(({ role }) => ownRoleList.includes(role)).map(({ stableId }) => stableId));
	const sourceNodeList = nodeList.filter(({ stableId }) => !ownIds.has(stableId));
	const nodesWithLabel = (label) => sourceNodeList.filter(({ labels }) => labels.includes(label));

	// --------------------------------------------------
	// ROWS AND TITLES

	// A field has no property for an empty cell.
	const rowList = nodesWithLabel('Sif260928Field').map(({ propertyByName }) => ({
		lineNumber: propertyByName.sourceLineNumber,
		cellList: columnList.map(({ propertyName }) => propertyByName[propertyName] ?? ''),
		description: propertyByName.description,
		descriptionQuoted: propertyByName.descriptionQuoted,
		xpath: propertyByName.xpath,
	}));
	const rowListByObjectPath = Map.groupBy(rowList, ({ xpath }) => objectPathOf(xpath));

	const tableList = nodesWithLabel('Sif260928Object').map(({ propertyByName: { path, tableTitleName } }) => {
		const lineNumberList = (rowListByObjectPath.get(path) || []).map(({ lineNumber }) => lineNumber);
		return { objectPath: path, title: `${tableTitleName}${titleEnd}`, lineNumber: Math.min(...lineNumberList) - 2 };
	});

	// --------------------------------------------------
	// THE FILE

	const lineByNumber = new Map([
		...rowList.map(({ lineNumber, cellList }) => [lineNumber, cellList.join('\t')]),
		...tableList.flatMap(({ lineNumber, title }) => [
			[lineNumber, title],
			[lineNumber + 1, columnLine],
		]),
	]);
	const lastLineNumber = rowList.reduce((last, { lineNumber }) => Math.max(last, lineNumber), 0);
	const rebuiltText = Array.from({ length: lastLineNumber }, (unused, index) => lineByNumber.get(index + 1) || '').join(lineEnd);

	// --------------------------------------------------
	// CONTAINERS

	// The source leaves them out. But the rows say which there must be, and each must be there once.
	const neededPaths = findContainerPaths(rowList.map(({ xpath }) => xpath));
	const containerPathList = nodesWithLabel('Sif260928Container').map(({ propertyByName }) => propertyByName.path);
	const containerFaultList = [
		...containerPathList.filter((path) => !neededPaths.delete(path)).map((path) => sayUnread('a container too many', path)),
		...[...neededPaths].map((path) => sayUnread('a container is missing', path)),
	];

	const statementList = [
		sheet.sayFile({ fileName, text: rebuiltText }),
		...tableList.map(sheet.sayTable),
		...rowList.map(sheet.sayRow),
		...containerFaultList,
		...listUnreadNodeProperties({ nodeList: sourceNodeList, readNameListByLabel, findLabel, stableUriPropertyName }),
		...listEdgeStatements({ nodeList, edgeList: edgeList.filter(({ edgeType }) => edgeType !== 'EMBEDS_TEXT_OF') }),
	];
	return { statementList, rebuiltText };
};

module.exports = { listGraphStatements };
