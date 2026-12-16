'use strict';

// Finds the elements in the sheet: findElements({ elementRowList, sourceProfile }) gives
// { elementList, faultList }.
//
// The sheet has elements of other models too. Only a row with something in the SEDM column is ours.
//
// Some elements have several rows, one for each of their domains or scopes. Those rows are one
// element, with a list of domains and a list of scopes. In every other column they must agree.

const { readText, readLines, readOption } = require('./readCells');
const stableIds = require('./stableIds');

const distinctOf = (list) => [...new Set(list)];

const findElements = ({ elementRowList, sourceProfile }) => {
	const { columnList, usedTemplateMark, noOptionSetText, optionLinePattern, elementFileName } = sourceProfile;
	const faultList = [];

	// --------------------------------------------------
	// COLUMNS

	const columnsOf = (...carriageList) =>
		columnList
			.map((column, position) => ({ ...column, position }))
			.filter(({ carriage }) => carriageList.includes(carriage));

	const [entityColumn] = columnsOf('identityEntity');
	const [categoryColumn] = columnsOf('identityCategory');
	const [nameColumn] = columnsOf('identityName');
	const [descriptionColumn] = columnsOf('description');
	const [optionSetColumn] = columnsOf('optionSet');
	const [membershipColumn] = columnsOf('membership');
	const textColumnList = columnsOf('text', 'membership', 'identityCategory');
	const listColumnList = columnsOf('textList');
	const templateColumnList = columnsOf('etlTemplate');
	const emptyColumnList = columnsOf('declaredEmpty');

	const readCell = ({ row, column }) => readText(row.cellList[column.position]);

	elementRowList.forEach((row) =>
		emptyColumnList
			.filter((column) => readCell({ row, column }))
			.forEach(({ position }) =>
				faultList.push(`${elementFileName}, line ${row.lineNumber}: column ${position + 1} was always empty, and nobody has said what it means`),
			),
	);

	// --------------------------------------------------
	// ONE ELEMENT

	const describeElement = ([stableId, rowList]) => {
		const origin = `${elementFileName}, line ${rowList.map(({ lineNumber }) => lineNumber).join(', ')}`;
		const [firstRow] = rowList;

		const readAgreed = (column, read = readText) => {
			const textList = distinctOf(rowList.map(({ cellList }) => JSON.stringify(read(cellList[column.position]))));
			if (textList.length > 1) {
				faultList.push(`${origin}: rows of one element differ in ${column.columnName}: ${textList.join(' and ')}`);
			}
			return JSON.parse(textList[0]);
		};

		const entityName = readCell({ row: firstRow, column: entityColumn });
		const elementName = readCell({ row: firstRow, column: nameColumn });
		const category = readCell({ row: firstRow, column: categoryColumn });
		if (!entityName || !elementName) {
			faultList.push(`${origin}: an element needs an entity and a name`);
		}

		const textPropertyList = textColumnList.map((column) => [column.propertyName, readAgreed(column)]);
		const listPropertyList = listColumnList.map((column) => {
			const textList = distinctOf(rowList.map((row) => readCell({ row, column }))).filter((text) => text);
			return [column.propertyName, textList.length > 0 ? JSON.stringify(textList) : ''];
		});

		const templateNameList = templateColumnList
			.filter((column) => {
				const mark = readAgreed(column);
				if (mark && mark !== usedTemplateMark) {
					faultList.push(`${origin}: ${column.columnName} is ${mark}, and it can only be ${usedTemplateMark} or empty`);
				}
				return mark;
			})
			.map(({ columnName }) => columnName);

		const lineList = readAgreed(optionSetColumn, readLines);
		const hasOptionSet = lineList.length > 0 && lineList.join() !== noOptionSetText;

		return {
			stableId,
			origin,
			entityName,
			elementName,
			path: [entityName, category, elementName].filter((part) => part).join(' / '),
			description: readAgreed(descriptionColumn) || undefined,
			carriedProperties: Object.fromEntries([...textPropertyList, ...listPropertyList].filter(([, text]) => text)),
			templateNameList,
			optionList: hasOptionSet ? lineList.map((line) => readOption({ line, optionLinePattern })) : [],
		};
	};

	// --------------------------------------------------
	// ALL OF THEM

	const rowListByStableId = Map.groupBy(
		elementRowList.filter((row) => readCell({ row, column: membershipColumn })),
		(row) =>
			stableIds.forElement({
				entityName: readCell({ row, column: entityColumn }),
				category: readCell({ row, column: categoryColumn }),
				elementName: readCell({ row, column: nameColumn }),
			}),
	);

	return { elementList: [...rowListByStableId].map(describeElement), faultList };
};

module.exports = { findElements };
