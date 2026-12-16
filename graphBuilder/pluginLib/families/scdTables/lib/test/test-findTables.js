'use strict';

const findTables = require('../findTables');
const { checkEqual, finish } = require('../../../../../test/testKit');

const find = (lineList) => findTables({ sourceText: lineList.join('\n') });

// --------------------------------------------------
// A HEADING, A CAPTION, A TABLE AND ITS NOTES

const rightLineList = [
	'### 5.1 Colours',
	'Some prose.',
	'<p align="center"><strong>Table 5—Colours</strong></p>',
	'',
	'<table>',
	'<thead>',
	'<tr><th>Ref</th></tr>',
	'</thead>',
	'<tr><td>red</td></tr>',
	'',
	'</table>',
	'',
	'> **NOTE 1**—Red is first.',
	'>',
	'> **NOTE 2**—So is blue.',
	'',
	'More prose.',
	'> A quotation that belongs to no table.',
];

checkEqual('the table, its rows and its notes', find(rightLineList), {
	tableList: [
		{
			tableNumber: 5,
			caption: 'Colours',
			headingText: '5.1 Colours',
			lineNumber: 5,
			rowLineList: [
				{ lineNumber: 7, lineText: '<tr><th>Ref</th></tr>' },
				{ lineNumber: 9, lineText: '<tr><td>red</td></tr>' },
			],
			noteList: [
				{ lineNumber: 13, noteNumber: '1', noteText: 'Red is first.' },
				{ lineNumber: 15, noteNumber: '2', noteText: 'So is blue.' },
			],
		},
	],
	faultList: [],
});

// --------------------------------------------------
// ONE DAMAGED LINE FOR EACH FAULT

const replaceLine = (lineNumber, lineText) => rightLineList.map((line, index) => (index === lineNumber - 1 ? lineText : line));

const faultTable = [
	['no caption', 3, '', ['line 5: a table without a caption']],
	['a line that is no row', 9, '<caption>red</caption>', ['line 9: unknown line in Table 5: <caption>red</caption>']],
	['a note in another form', 15, '> Note 2: so is blue.', ['line 15: unknown note below Table 5: > Note 2: so is blue.']],
];

faultTable.forEach(([what, lineNumber, lineText, faultList]) =>
	checkEqual(what, find(replaceLine(lineNumber, lineText)).faultList, faultList),
);
checkEqual('no end', find(rightLineList.slice(0, 9)).faultList, ['line 5: Table 5 has no end']);

finish();
