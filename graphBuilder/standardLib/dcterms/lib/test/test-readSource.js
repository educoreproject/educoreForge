'use strict';

const readSource = require('../readSource');
const { checkEqual, finish } = require('../../../../test/testKit');

const state = (subject, predicateIri) => ({ subjectTerm: { termKind: 'iri', iri: subject }, predicateIri });
const statementList = [state('b', 'one'), state('a', 'two'), state('b', 'three')];
const readTurtle = ({ filePath }, callback) => (filePath === 'right' ? callback('', { statementList }) : callback(`no file ${filePath}`));
const read = readSource({ pluginLib: { readTurtle } });

read({ sourcePath: 'right' }, (err, result) => {
	const { statementListBySubjectIri } = result.parsed;
	checkEqual('subjects and statements keep their order', Object.entries(statementListBySubjectIri), [
		['b', [statementList[0], statementList[2]]],
		['a', [statementList[1]]],
	]);
});
read({ sourcePath: 'absent' }, (err) => checkEqual('no file', err, 'readSource: no file absent'));

finish();
