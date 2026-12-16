'use strict';

// Reads a Turtle or an N-Triples file: { iriByPrefix, statementList }
//
// A statement is { subjectTerm, predicateIri, objectTerm, lineNumber }. A term is one of
//     { termKind: 'iri', iri }
//     { termKind: 'literal', lexicalForm, datatypeIri, languageTag }     languageTag only where there is one
//     { termKind: 'blankNode', blankNodeLabel }
// Prefixed names come expanded.

const parseTurtle = require('./lib/parseTurtle');
const readText = require('./readText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ filePath }, callback) => {
		readText({ filePath }, (readError, result) => {
			if (readError) {
				callback(`${moduleName}: ${readError}`);
				return;
			}
			const { err, iriByPrefix, statementList } = parseTurtle({ turtleText: result.text });
			if (err) {
				callback(`${moduleName}: ${filePath}: ${err}`);
				return;
			}
			callback('', { iriByPrefix, statementList });
		});
	};

module.exports = moduleFunction({ moduleName });
