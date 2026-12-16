'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readSource = require('../readSource');
const { checkEqual, finish } = require('../../../../test/testKit');

const sourceProfile = {
	elementFileName: 'elements.csv',
	structuresFileName: 'structures.json',
	columnList: [{ columnName: 'Name' }, { columnName: 'Description' }, { columnName: 'Description' }],
};

const read = (headerList, callback) => {
	const rowList = [{ lineNumber: 2, cellList: ['a', 'b', 'c'], cellByHeader: { Name: 'a' } }];
	const pluginLib = {
		readCsv: (request, readCallback) => readCallback('', { headerList, rowList }),
		readJson: ({ filePath }, readCallback) => readCallback('', { document: { from: filePath } }),
	};
	readSource({ pluginLib, sourceProfile })({ sourcePath: 'folder' }, callback);
};

const faultTable = [
	['a column is gone', ['Name', 'Description'], '2 columns, and the profile has 3'],
	['another column', ['Name', 'Description', 'Example'], 'column 3 is Example, and the profile has Description'],
];

const taskList = new taskListPlus();

taskList.push((args, next) => {
	read(['Name', 'Description', 'Description'], (err, result) => {
		checkEqual('both files', [err, result], [
			'',
			{ parsed: { elementRowList: [{ lineNumber: 2, cellList: ['a', 'b', 'c'] }], structures: { from: 'folder/structures.json' } } },
		]);
		next('', args);
	});
});

faultTable.forEach(([what, headerList, fault]) =>
	taskList.push((args, next) => {
		read(headerList, (err) => {
			checkEqual(what, err, `readSource: elements.csv: ${fault}`);
			next('', args);
		});
	}),
);

pipeRunner(taskList.getList(), {}, (err) => {
	checkEqual('the list ran to its end', err, '');
	finish();
});
