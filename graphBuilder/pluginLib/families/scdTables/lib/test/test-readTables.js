'use strict';

const readTables = require('../readTables');
const { checkEqual, finish } = require('../../../../../test/testKit');

const caption = (tableNumber, text) => `<p align="center"><strong>Table ${tableNumber}—${text}</strong></p>`;
const classTable = [caption(1, 'Classes'), '<table>', '<tr><th>Ref</th><th>Class</th></tr>', '<tr><td>5.1</td><td>Colour</td></tr>', '<tr><td colspan="2">NOTE 1—In the table.</td></tr>', '</table>'];
const propertyTable = [caption(2, 'Colour'), '<table>', '<tr><th>Ref</th><th>Property</th></tr>', '<tr><td>5.1.1</td><td>hue</td></tr>', '</table>', '', '> **NOTE 1**—Below the table.'];

const tableProfile = {
	classTable: { definitionTableNumber: 1, termTableNumber: null },
	propertyTableList: [{ owningClass: 'Colour', definitionTableNumber: 2, termTableNumber: null }],
	optionSetList: [],
	namespaceTable: null,
	notCarriedTableList: [],
	columnNameByHeader: { Ref: 'clauseRef', Class: 'alias', Property: 'alias' },
	knownMistakeList: [{ mistakeId: 'D1', tableNumber: 2, rowFirstCell: '5.1.1' }],
};
const read = (...tableLineList) => readTables({ sourceText: ['## 5. Model', ...tableLineList.flat()].join('\n'), tableProfile });

// --------------------------------------------------
// TWO TABLES

checkEqual('both tables, with the notes of either form', read(classTable, propertyTable), {
	tableByNumber: {
		1: {
			tableNumber: 1,
			caption: 'Classes',
			headingText: '5. Model',
			lineNumber: 3,
			noteTextByNumber: { 1: 'In the table.' },
			rowList: [{ lineNumber: 5, cellByColumnName: { clauseRef: '5.1', alias: 'Colour' }, mistakeIdList: [] }],
		},
		2: {
			tableNumber: 2,
			caption: 'Colour',
			headingText: '5. Model',
			lineNumber: 9,
			noteTextByNumber: { 1: 'Below the table.' },
			rowList: [{ lineNumber: 11, cellByColumnName: { clauseRef: '5.1.1', alias: 'hue' }, mistakeIdList: ['D1'] }],
		},
	},
	faultList: [],
});

// --------------------------------------------------
// FAULTS OF A TABLE AND OF THE DOCUMENT

const change = (lineList, oldText, newText) => lineList.map((line) => line.replace(oldText, newText));
const faultTable = [
	['a table is missing', [propertyTable], ['Table 1 is missing']],
	['a table nobody expects', [classTable, propertyTable, change(classTable, 'Table 1', 'Table 3')], ["Table 3 isn't in the profile"]],
	['a table twice', [classTable, propertyTable, classTable], ['Table 1 is there twice']],
	['an unknown column', [change(classTable, '>Class<', '>Kind<'), propertyTable], ['line 3: Table 1 has an unknown column: Kind']],
	['two columns for one property', [change(classTable, '>Ref<', '>Property<'), propertyTable], ['line 3: Table 1 has two columns for alias']],
	['one note number twice', [classTable, propertyTable, '> **NOTE 1**—Again.'], ['line 9: Table 2 has two notes 1']],
	['a known mistake whose row is gone', [classTable, change(propertyTable, '5.1.1', '5.1.9')], ['known mistake without its row (mistake, table, row): D1 2 5.1.1']],
];
faultTable.forEach(([what, tableLineList, faultList]) => checkEqual(what, read(...tableLineList).faultList, faultList));

const withoutHeader = classTable.filter((line) => !line.includes('<th>'));
checkEqual('no header row', read(withoutHeader, propertyTable).faultList[0], 'line 3: Table 1 has 0 header rows');

finish();
