'use strict';

const readSource = require('../readSource');
const { checkEqual, finish } = require('../../../../test/testKit');

const fileByPath = {
	'right/a.ttl': { iriByPrefix: { x: 'urn:x#', y: 'urn:y#' }, statementList: ['one'] },
	'right/b.ttl': { iriByPrefix: { y: 'urn:y#', z: 'urn:z#' }, statementList: ['two'] },
	'damaged/a.ttl': { iriByPrefix: { x: 'urn:x#' }, statementList: [] },
	'damaged/b.ttl': { iriByPrefix: { x: 'urn:other#' }, statementList: [] },
};
const readTurtle = ({ filePath }, callback) =>
	fileByPath[filePath] ? callback('', fileByPath[filePath]) : callback(`no file ${filePath}`);
const read = readSource({ pluginLib: { readTurtle }, sourceFileNameList: ['a.ttl', 'b.ttl'] });

read({ sourcePath: 'right' }, (err, result) =>
	checkEqual('two files, one list of prefixes', [err, result], [
		'',
		{
			parsed: {
				fileList: [
					{ sourceFileName: 'a.ttl', statementList: ['one'] },
					{ sourceFileName: 'b.ttl', statementList: ['two'] },
				],
				iriByPrefix: { x: 'urn:x#', y: 'urn:y#', z: 'urn:z#' },
			},
		},
	]),
);
read({ sourcePath: 'damaged' }, (err) =>
	checkEqual('one prefix, two meanings', err, 'readSource: the prefix x is urn:x# in one file and urn:other# in another'),
);
read({ sourcePath: 'absent' }, (err) => checkEqual('no file', err, 'readSource: no file absent/a.ttl'));

finish();
