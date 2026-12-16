'use strict';

// The forge's readSource over a document typed by hand, and over the same one with two faults.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const scdTables = require('../scdTables');
const { checkEqual, finish } = require('../../../../test/testKit');

const sourceText = [
	'<p align="center"><strong>Table 1—Classes</strong></p>',
	'<table>',
	'<tr><th>Class</th></tr>',
	'<tr><td>Colour</td></tr>',
	'</table>',
].join('\n');
const textByPath = { right: sourceText, damaged: `${sourceText}\n> Two.\n<table>\n</table>` };

const pluginLib = {
	readText: ({ filePath }, callback) =>
		textByPath[filePath] ? callback('', { text: textByPath[filePath] }) : callback(`readText: no file ${filePath}`),
};
const tableProfile = {
	classTable: { definitionTableNumber: 1, termTableNumber: null },
	propertyTableList: [],
	optionSetList: [],
	namespaceTable: null,
	notCarriedTableList: [],
	columnNameByHeader: { Class: 'alias' },
	knownMistakeList: [],
};
const { readSource } = scdTables({ pluginLib }).makeForge({ tableProfile });

const taskList = new taskListPlus();

taskList.push((args, next) => {
	readSource({ sourcePath: 'right' }, (err, result) => {
		checkEqual('one class', [err, result.parsed.tableByNumber[1].rowList[0].cellByColumnName], ['', { alias: 'Colour' }]);
		next('', args);
	});
});

taskList.push((args, next) => {
	readSource({ sourcePath: 'damaged' }, (err, result) => {
		const [firstLine, ...faultList] = err.split('\n');
		checkEqual('no result', result, undefined);
		checkEqual('the file is named', firstLine, `makeForge: ${faultList.length} faults in damaged:`);
		checkEqual('both faults', faultList.slice(0, 2), ['line 6: unknown note below Table 1: > Two.', 'line 7: a table without a caption']);
		next('', args);
	});
});

taskList.push((args, next) => {
	readSource({ sourcePath: 'absent' }, (err) => {
		checkEqual('an unreadable file', err, 'makeForge: readText: no file absent');
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	checkEqual('the list ran to its end', err, '');
	finish();
});
