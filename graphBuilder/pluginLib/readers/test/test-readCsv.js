'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readCsv = require('../readCsv');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'readCsv-')), 'sample.csv');
const row = (lineNumber, cellList, cellByHeader) => ({ lineNumber, cellList, cellByHeader });

// --------------------------------------------------
// RIGHT FILES: the text, the columns, the rows

const rightTable = [
	['plain cells', 'a,b\n1, 2 \n', ['a', 'b'], [row(2, ['1', ' 2 '], { a: '1', b: ' 2 ' })]],
	['a quoted comma', 'a,b\n"1,5",2', ['a', 'b'], [row(2, ['1,5', '2'], { a: '1,5', b: '2' })]],
	['a doubled quote', 'a\n"say ""x"""\n', ['a'], [row(2, ['say "x"'], { a: 'say "x"' })]],
	['a quoted line feed, and the line of the next row', 'a\r\n"1\n2"\r\n3\r\n', ['a'], [row(2, ['1\n2'], { a: '1\n2' }), row(4, ['3'], { a: '3' })]],
	['empty cells, the last one at the end of the file', 'a,b\n"",', ['a', 'b'], [row(2, ['', ''], { a: '', b: '' })]],
	['two columns with one name', 'a,b,a\n1,2,3', ['a', 'b', 'a'], [row(2, ['1', '2', '3'], { b: '2' })]],
];

// --------------------------------------------------
// WRONG FILES: the text, the fault

const wrongTable = [
	['a short row', 'a,b\n1,2\n3\n', 'line 3: 1 cells for 2 columns'],
	['a long row', 'a\n1,2\n', 'line 2: 2 cells for 1 columns'],
	['a quote that never closes', 'a\n"1\n', "line 2: a cell that isn't CSV"],
	['text after a closing quote', 'a\n"1"2\n', "line 2: a cell that isn't CSV"],
	['a quote inside a plain cell', 'a\n1"2"\n', "line 2: a cell that isn't CSV"],
	['an empty file', '', 'the file is empty'],
];

const taskList = new taskListPlus();

rightTable.forEach(([what, csvText, headerList, rowList]) =>
	taskList.push((args, next) => {
		fs.writeFileSync(filePath, csvText);
		readCsv({ filePath }, (err, result) => {
			checkEqual(what, [err, result], ['', { headerList, rowList }]);
			next('', args);
		});
	}),
);

wrongTable.forEach(([what, csvText, fault]) =>
	taskList.push((args, next) => {
		fs.writeFileSync(filePath, csvText);
		readCsv({ filePath }, (err, result) => {
			checkIncludes(what, err, `sample.csv: ${fault}`);
			checkEqual(`${what}: no result`, result, undefined);
			next('', args);
		});
	}),
);

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(path.dirname(filePath), { recursive: true });
	checkEqual('the list ran to its end', err, '');
	finish();
});
