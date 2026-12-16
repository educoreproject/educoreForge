'use strict';

// What the document's tables say, as statements:
//
//     cell|<table>|<row>|<column>|<text>                  a row is known by its first cell
//     caption|<table>|<text>                              of an option set's table, whose node has it as its name
//     heading|<table>|<text>                              the section that such a table is in
//     note|<table>|<row>|<number>|<text>                  at each row that needs the note
//     mistake|<table>|<row>|<id>                          the profile's known mistakes, at the row that defines the term
//     node|<its tables>|<row>|<stableId>                  each row that defines a term is one node
//     held|<stableId>|<role>|<label>|<parentId>|<owner>
//     namespace|<stableId>|<namespace's stableId>

const splitTables = require('./splitTables');
const makeStableIds = require('../stableIds');
const { optionSetRowName } = require('./comparisonFacts.json');

const citedNotePattern = /NOTE (\d+)/g;

const makeReadSourceTables = ({ collectStatements, tableProfile, rootStableId }) => {
	const { classTable, propertyTableList, optionSetList, namespaceTable, notCarriedTableList } = tableProfile;
	const { columnNameByHeader, knownMistakeList, perStandardLabelByRole } = tableProfile;
	const stableIds = makeStableIds(tableProfile);

	// --------------------------------------------------
	// THE TABLES WHOSE ROWS ARE NODES

	const termTableList = [
		{
			...classTable,
			role: 'DmeClass',
			ownerStableId: rootStableId,
			stableIdOf: (className) => stableIds.forClass({ className }),
		},
		...propertyTableList.map((table) => ({
			...table,
			role: 'DmeProperty',
			ownerStableId: stableIds.forClass({ className: table.owningClass }),
			stableIdOf: (propertyName) => stableIds.forProperty({ className: table.owningClass, propertyName }),
		})),
		...optionSetList.map((table) => {
			const place = { className: table.owningClass, propertyName: table.propertyAlias };
			return {
				...table,
				role: 'DmeOptionValue',
				ownerStableId: stableIds.forOptionSet(place),
				stableIdOf: (valueName) => stableIds.forOptionValue({ ...place, valueName }),
				optionSetOwnerStableId: stableIds.forProperty(place),
			};
		}),
	];

	// --------------------------------------------------
	// A ROW'S CELLS BY COLUMN

	const nameCells = ({ tableNumber, headerList, row, statements }) => {
		const missingHeaderList = knownMistakeList
			.filter((mistake) => mistake.tableNumber === tableNumber && mistake.rowFirstCell === row.cellList[0])
			.flatMap((mistake) => mistake.missingHeaderList || []);
		const presentHeaderList = headerList.filter((header) => !missingHeaderList.includes(header));
		if (presentHeaderList.length !== row.cellList.length) {
			statements.faultList.push(
				`line ${row.lineNumber}: Table ${tableNumber} has ${row.cellList.length} cells for ${presentHeaderList.length} columns`
			);
		}
		const cellByColumnName = Object.fromEntries(
			presentHeaderList.map((header, index) => [columnNameByHeader[header] || header, row.cellList[index]])
		);
		return { rowName: row.cellList[0], sourceLocation: `line ${row.lineNumber}`, cellByColumnName };
	};

	// --------------------------------------------------
	// THE STATEMENTS

	const addCells = ({ table: { tableNumber, rowList }, statements }) => {
		const isCarried = !notCarriedTableList.some((notCarried) => notCarried.tableNumber === tableNumber);
		rowList.forEach(({ rowName, sourceLocation, cellByColumnName }) =>
			Object.entries(cellByColumnName).forEach(([columnName, cellText]) =>
				statements.addKey(['cell', tableNumber, rowName, columnName, cellText], {
					...(!isCarried && { omittedKind: 'notCarriedTable' }),
					sourceLocation,
				})
			)
		);
	};

	// a note at each row that cites it; one that no row needs is said once, and left out
	const addNotes = ({ table: { tableNumber, rowList, noteList }, statements }) => {
		const { noteNumberListByPrefix } = namespaceTable?.tableNumber === tableNumber ? namespaceTable : {};
		const neededList = rowList.flatMap(({ rowName, cellByColumnName: { description = '' } }) =>
			(noteNumberListByPrefix?.[rowName] || [...description.matchAll(citedNotePattern)].map(([, noteNumber]) => noteNumber)).map(
				(noteNumber) => ({ rowName, noteNumber })
			)
		);
		neededList.forEach(({ rowName, noteNumber }) => {
			const { noteText } = noteList.find((note) => note.noteNumber === noteNumber) || {};
			statements.addKey(['note', tableNumber, rowName, noteNumber, noteText]);
		});
		noteList
			.filter((note) => !neededList.some(({ noteNumber }) => noteNumber === note.noteNumber))
			.forEach(({ noteNumber, noteText }) =>
				statements.addKey(['note', tableNumber, '', noteNumber, noteText], { omittedKind: 'uncitedNote' })
			);
	};

	const addCaption = ({ table: { tableNumber, caption, headingText }, statements }) => {
		const isOptionSet = optionSetList.some(({ definitionTableNumber }) => definitionTableNumber === tableNumber);
		statements.addKey(['caption', tableNumber, caption], isOptionSet ? {} : { omittedKind: 'tableCaption' });
		if (isOptionSet) {
			statements.addKey(['heading', tableNumber, headingText]);
		}
	};

	const addNode = ({ tableNumberList, rowName, stableId, role, ownerStableId, statements }) => {
		const tablesText = tableNumberList.filter((tableNumber) => tableNumber).map((tableNumber) => `Table ${tableNumber}`).join(', ');
		statements.addKey(['node', tablesText, rowName, stableId]);
		statements.addKey(['held', stableId, role, perStandardLabelByRole[role], ownerStableId, ownerStableId]);
	};

	const addTerms = ({ termTable, tableByNumber, statements }) => {
		const { definitionTableNumber, termTableNumber, role, ownerStableId, stableIdOf, optionSetOwnerStableId } = termTable;
		const nameOf = ({ cellByColumnName }) => cellByColumnName.alias;
		const definitionRowList = tableByNumber[definitionTableNumber].rowList;
		const tableNumberList = [definitionTableNumber, termTableNumber];
		const termRowList = termTableNumber ? tableByNumber[termTableNumber].rowList : [];

		if (optionSetOwnerStableId) {
			addNode({
				tableNumberList,
				rowName: optionSetRowName,
				stableId: ownerStableId,
				role: 'DmeOptionSet',
				ownerStableId: optionSetOwnerStableId,
				statements,
			});
		}
		definitionRowList.forEach((row) => {
			const stableId = stableIdOf(nameOf(row));
			addNode({ tableNumberList, rowName: row.rowName, stableId, role, ownerStableId, statements });

			const { rowName: termRowName } = termRowList.find((termRow) => nameOf(termRow) === nameOf(row)) || {};
			const mistakeIdList = knownMistakeList
				.filter(
					({ tableNumber, rowFirstCell }) =>
						(tableNumber === definitionTableNumber && rowFirstCell === row.rowName) ||
						(tableNumber === termTableNumber && rowFirstCell === termRowName)
				)
				.map(({ mistakeId }) => mistakeId);
			[...new Set(mistakeIdList)].forEach((mistakeId) =>
				statements.addKey(['mistake', definitionTableNumber, row.rowName, mistakeId])
			);
		});
		termRowList
			.filter(({ cellByColumnName: { termNamespace } }) => termNamespace !== namespaceTable.noIriCellText)
			.forEach((termRow) =>
				statements.addKey([
					'namespace',
					stableIdOf(nameOf(termRow)),
					stableIds.forNamespace({ namespacePrefix: termRow.cellByColumnName.termNamespace }),
				])
			);
	};

	const addNamespaces = ({ tableByNumber, statements }) => {
		const { tableNumber } = namespaceTable;
		tableByNumber[tableNumber].rowList.forEach(({ rowName }) =>
			addNode({
				tableNumberList: [tableNumber],
				rowName,
				stableId: stableIds.forNamespace({ namespacePrefix: rowName }),
				role: 'DmeSupport',
				ownerStableId: rootStableId,
				statements,
			})
		);
	};

	// --------------------------------------------------
	// THE DOCUMENT

	return ({ sourceText }) => {
		const statements = collectStatements();
		const { tableList, faultList } = splitTables({ sourceText });
		const namedTableList = tableList.map((table) => ({
			...table,
			rowList: table.rowList.map((row) => nameCells({ ...table, row, statements })),
		}));
		const tableByNumber = Object.fromEntries(namedTableList.map((table) => [table.tableNumber, table]));
		const missingNumberList = [...termTableList, ...(namespaceTable ? [namespaceTable] : [])]
			.flatMap(({ definitionTableNumber, termTableNumber, tableNumber }) => [definitionTableNumber, termTableNumber, tableNumber])
			.filter((tableNumber) => tableNumber && !tableByNumber[tableNumber]);

		statements.faultList.push(...faultList, ...missingNumberList.map((tableNumber) => `the source has no Table ${tableNumber}`));
		if (statements.faultList.length > 0) {
			return statements;
		}
		namedTableList.forEach((table) => {
			addCaption({ table, statements });
			addCells({ table, statements });
			addNotes({ table, statements });
		});
		termTableList.forEach((termTable) => addTerms({ termTable, tableByNumber, statements }));
		if (namespaceTable) {
			addNamespaces({ tableByNumber, statements });
		}
		return statements;
	};
};

module.exports = makeReadSourceTables;
