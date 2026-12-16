'use strict';

// A fault in either file is told with the file's name.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const fs = require('fs');
const os = require('os');
const path = require('path');

const { checkEqual, finish } = require('../../../../../../test/testKit');
const { tablesFileName, rowsFileName } = require('../../repairRules.json');
const readReferenceFiles = require('../readReferenceFiles');

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'referenceFiles-'));
const rowsFilePath = path.join(folder, 'rows.sql');
fs.writeFileSync(rowsFilePath, 'INSERT INTO dbo.[RefOne]');

const rightTables =
	"sp_addextendedproperty @name = N'CEDS_GlobalId', @value = N'1', @level0type = N'SCHEMA', @level0name = N'dbo', @level1type = N'TABLE', @level1name = N'RefOne'";
const caseList = [
	['the file of the tables', '', `1 fault in ${tablesFileName}:\n  no table has the property CEDS_GlobalId`],
	['the file of the rows', rightTables, `1 fault in ${rowsFileName}:\n  1 of 1 INSERT statements are in a form nobody has seen`],
];

const taskList = new taskListPlus();
caseList.forEach(([what, tablesText, expectedText]) => {
	taskList.push((args, next) => {
		const readText = (request, callback) => callback('', { text: tablesText });
		readReferenceFiles({ readText })({ tablesFilePath: 'tables.sql', rowsFilePath }, (err) => {
			checkEqual(what, err, expectedText);
			next('', args);
		});
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(folder, { recursive: true });
	finish(err);
});
