'use strict';

const nameCells = require('../nameCells');
const { checkEqual, finish } = require('../../../../../test/testKit');

const knownMistakeList = [
	{ mistakeId: 'D1', tableNumber: 5, rowFirstCell: '1.2', missingHeaderList: ['Range'] },
	{ mistakeId: 'D2', tableNumber: 5, rowFirstCell: '1.3', emptyHeaderList: ['Range'] },
	{ mistakeId: 'D3', tableNumber: 5, rowFirstCell: '1.3' },
	{ mistakeId: 'D4', tableNumber: 6, rowFirstCell: '1.1' },
];
const name = (...cellList) =>
	nameCells({
		tableNumber: 5,
		lineNumber: 9,
		headerList: ['Ref', 'Range', 'Ord.'],
		cellList,
		columnNameByHeader: { Ref: 'clauseRef', Range: 'range', 'Ord.': 'ordinality' },
		knownMistakeList,
	});

checkEqual('a whole row; a mistake of another table is not its own', name('1.1', 'text', 'M'), {
	row: { lineNumber: 9, cellByColumnName: { clauseRef: '1.1', range: 'text', ordinality: 'M' }, mistakeIdList: [] },
	faultList: [],
});
checkEqual('a cell known to be missing', name('1.2', 'O').row, {
	lineNumber: 9,
	cellByColumnName: { clauseRef: '1.2', ordinality: 'O' },
	mistakeIdList: ['D1'],
});
checkEqual('a cell known to be empty, and a second mistake', name('1.3', '', 'O').row, {
	lineNumber: 9,
	cellByColumnName: { clauseRef: '1.3', range: '', ordinality: 'O' },
	mistakeIdList: ['D2', 'D3'],
});

checkEqual('a missing cell', name('1.1', 'M').faultList, ['line 9: Table 5, row 1.1: 2 cells for 3 columns']);
checkEqual('the missing cell is back', name('1.2', 'text', 'O').faultList, ['line 9: Table 5, row 1.2: 3 cells for 2 columns']);
checkEqual('an empty cell', name('1.1', 'text', '').faultList, ['line 9: Table 5, row 1.1: the cell Ord. is empty']);
checkEqual('the empty cell is filled', name('1.3', 'text', 'O').faultList, [
	"line 9: Table 5, row 1.3: the cell Range isn't empty any more; take it off the known mistakes",
]);

finish();
