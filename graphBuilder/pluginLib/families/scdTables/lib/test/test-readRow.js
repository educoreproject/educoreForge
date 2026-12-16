'use strict';

const readRow = require('../readRow');
const { checkEqual, finish } = require('../../../../../test/testKit');

const read = (lineText) => readRow({ lineText, lineNumber: 9 });

// --------------------------------------------------
// THE THREE KINDS OF ROW

checkEqual('a header', read('<tr><th>Ref</th><th>Name</th></tr>'), { rowKind: 'header', cellList: ['Ref', 'Name'], faultList: [] });
checkEqual('cells, one of them empty', read('<tr><td>1.1</td><td></td><td> the <code>name</code></td></tr>'), {
	rowKind: 'data',
	cellList: ['1.1', '', ' the name'],
	faultList: [],
});
checkEqual('two notes in one row', read('<tr><td colspan="2">NOTE 1—See NOTE 2. NOTE 2—Second.  </td></tr>'), {
	rowKind: 'notes',
	noteList: [
		{ noteNumber: '1', noteText: 'See NOTE 2.' },
		{ noteNumber: '2', noteText: 'Second.' },
	],
	faultList: [],
});
checkEqual('a note without a number', read('<tr><td colspan="2">NOTE—Only one.</td></tr>').noteList, [{ noteNumber: '', noteText: 'Only one.' }]);

// --------------------------------------------------
// WHAT IT CAN'T READ

const faultTable = [
	['<tr><td>a</td>b<td>c</td></tr>', 'line 9: not a row of cells: <tr><td>a</td>b<td>c</td></tr>'],
	['<tr><th>a</th><td>b</td></tr>', 'line 9: not a row of cells: <tr><th>a</th><td>b</td></tr>'],
	['<tr><td colspan="2">NOTE 1-a</td></tr>', 'line 9: not a row of cells: <tr><td colspan="2">NOTE 1-a</td></tr>'],
	['<tr><td colspan="2">NOTES: a. NOTE 1—b</td></tr>', 'line 9: not a row of cells: <tr><td colspan="2">NOTES: a. NOTE 1—b</td></tr>'],
	['<tr><td colspan="2">a</td></tr>', 'line 9: not a row of cells: <tr><td colspan="2">a</td></tr>'],
	['<tr><td>a</td>', 'line 9: not a row of cells: <tr><td>a</td>'],
	['<tr><td>a <b>b</b></td></tr>', 'line 9: unknown markup in a cell: a <b>b</b>'],
	['<tr><td>a &amp; b</td></tr>', 'line 9: unknown markup in a cell: a &amp; b'],
	['<tr><td colspan="2">NOTE 1—a <b>b</b></td></tr>', 'line 9: unknown markup in the notes'],
];

faultTable.forEach(([lineText, fault]) => checkEqual(lineText, read(lineText).faultList, [fault]));

finish();
