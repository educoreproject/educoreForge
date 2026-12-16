'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readTurtle = require('../readTurtle');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'readTurtle-')), 'sample.nt');
const taskList = new taskListPlus();

taskList.push((args, next) => {
	fs.writeFileSync(filePath, '<urn:a> <urn:b> <urn:c> .\n');
	readTurtle({ filePath }, (err, result) => {
		checkEqual('one line of N-Triples', [err, result], [
			'',
			{
				iriByPrefix: {},
				statementList: [
					{ subjectTerm: { termKind: 'iri', iri: 'urn:a' }, predicateIri: 'urn:b', objectTerm: { termKind: 'iri', iri: 'urn:c' }, lineNumber: 1 },
				],
			},
		]);
		next('', args);
	});
});

taskList.push((args, next) => {
	fs.writeFileSync(filePath, '<urn:a> <urn:b> .\n');
	readTurtle({ filePath }, (err, result) => {
		checkIncludes('the file and the line are named', err, 'sample.nt: line 1: expected');
		checkEqual('no result', result, undefined);
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(path.dirname(filePath), { recursive: true });
	checkEqual('the list ran to its end', err, '');
	finish();
});
