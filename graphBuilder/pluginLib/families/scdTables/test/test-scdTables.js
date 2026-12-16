'use strict';

// The forge over a document typed by hand, and over the same one with two faults.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const completeForge = require('../../../completion/completeForge');
const vocabulary = require('../../../vocabulary/vocabulary');
const scdTables = require('../scdTables');
const { checkEqual, finish } = require('../../../../test/testKit');

const sourceText = [
	'<p align="center"><strong>Table 1—Classes</strong></p>',
	'<table>',
	'<tr><th>Class</th><th>Definition</th></tr>',
	'<tr><td>Colour</td><td>See NOTE 1.</td></tr>',
	'</table>',
].join('\n');
const textByPath = { right: sourceText, damaged: `${sourceText}\n> Two.\n<table>\n</table>` };

const pluginLib = {
	completeForge,
	vocabulary,
	readText: ({ filePath }, callback) =>
		textByPath[filePath] ? callback('', { text: textByPath[filePath] }) : callback(`readText: no file ${filePath}`),
};
const standardFacts = { standardKey: 'made-up', sourceFileName: 'tables.md' };
const tableProfile = {
	stableIdPrefix: 'p:',
	perStandardLabelByRole: { DmeClass: 'PClass' },
	classTable: { definitionTableNumber: 1, termTableNumber: null },
	propertyTableList: [],
	optionSetList: [],
	namespaceTable: null,
	notCarriedTableList: [],
	columnNameByHeader: { Class: 'alias', Definition: 'description' },
	knownMistakeList: [],
};
const { readSource, describeStandard, describeSource, describeRoot, buildGraph } = scdTables({ pluginLib }).makeForge({ standardFacts, tableProfile });

const taskList = new taskListPlus();

taskList.push((args, next) => {
	readSource({ sourcePath: 'right' }, (err, result) => {
		checkEqual('one class', [err, result.parsed.tableByNumber[1].rowList[0].cellByColumnName], ['', { alias: 'Colour', description: 'See NOTE 1.' }]);
		next('', args);
	});
});

taskList.push((args, next) => {
	readSource({ sourcePath: 'damaged' }, (err, result) => {
		const [firstLine, ...faultList] = err.split('\n  ');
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

taskList.push((args, next) => {
	describeStandard({}, (err, result) => checkEqual('the standard', [err, result], ['', standardFacts]));
	describeRoot({}, (err, result) => checkEqual('the root', [err, result], ['', {}]));
	describeSource({ sourceLocation: { upstreamUrl: 'https://x.org/tables.md' } }, (err, result) =>
		checkEqual('the source', [err, result], [
			'',
			{
				selfDescribedVersion: null,
				sourceFormat: 'markdown-html-tables',
				sourceFiles: ['tables.md'],
				sourceUrl: 'https://x.org/tables.md',
			},
		]),
	);
	next('', args);
});

taskList.push((args, next) => {
	const graphKit = { rootStableId: 'p:root', makeNode: () => {}, addEdge: () => {} };
	const makeParsed = (noteTextByNumber) => ({
		tableByNumber: {
			1: {
				tableNumber: 1,
				noteTextByNumber,
				rowList: [{ lineNumber: 4, cellByColumnName: { alias: 'Colour', description: 'See NOTE 1.' }, mistakeIdList: [] }],
			},
		},
	});
	buildGraph({ parsed: makeParsed({ 1: 'Red.' }), graphKit }, (err, result) => checkEqual('a graph', [err, result], ['', {}]));
	buildGraph({ parsed: makeParsed({}), graphKit }, (err) =>
		checkEqual('a fault in the tables', err, 'makeForge: 1 fault in the tables:\n  line 4: Colour: Table 1 has no NOTE 1'),
	);
	next('', args);
});

pipeRunner(taskList.getList(), {}, (err) => {
	checkEqual('the list ran to its end', err, '');
	finish();
});
