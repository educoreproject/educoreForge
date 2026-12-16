'use strict';

const writeTerm = require('../writeTerm');
const { checkEqual, finish } = require('../../../test/testKit');

checkEqual('an IRI', writeTerm({ termKind: 'iri', iri: 'v:a' }), '<v:a>');
checkEqual('a blank node', writeTerm({ termKind: 'blankNode', blankNodeLabel: 'b1' }), '_:b1');
checkEqual('a language', writeTerm({ termKind: 'literal', lexicalForm: 'a', languageTag: 'en' }), '"a"@en');
checkEqual('a datatype', writeTerm({ termKind: 'literal', lexicalForm: 3, datatypeIri: 'x:int' }), '"3"^^<x:int>');
checkEqual('what must be escaped', writeTerm({ termKind: 'literal', lexicalForm: 'a"\\\n\r', languageTag: 'en' }), '"a\\"\\\\\\n\\r"@en');

finish();
