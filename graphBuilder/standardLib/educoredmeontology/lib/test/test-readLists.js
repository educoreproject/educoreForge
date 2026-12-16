'use strict';

const readLists = require('../readLists');
const rdfIris = require('../rdfIris.json');
const { checkEqual, finish } = require('../../../../test/testKit');

const blank = (blankNodeLabel) => ({ termKind: 'blankNode', blankNodeLabel });
const iri = (text) => ({ termKind: 'iri', iri: text });
const makeCell = (label, itemTerm, nextTerm) => [
	{ subjectTerm: blank(label), predicateIri: rdfIris.first, objectTerm: itemTerm },
	{ subjectTerm: blank(label), predicateIri: rdfIris.rest, objectTerm: nextTerm },
];
const nil = iri(rdfIris.nil);
const read = (...cellList) => readLists({ sourceFileName: 'a.ttl', statementList: [{ subjectTerm: iri('x') }, ...cellList.flat()] });

checkEqual('two lists', read(makeCell('b2', iri('two'), nil), makeCell('b1', iri('one'), blank('b2')), makeCell('b3', iri('three'), nil)), {
	itemIriListByLabel: { b1: ['one', 'two'], b3: ['three'] },
	faultList: [],
});

const fault = (label) => ({ itemIriListByLabel: {}, faultList: [`a.ttl: the blank node ${label} isn't part of a list of IRIs`] });
checkEqual('an item that is a text', read(makeCell('b1', { termKind: 'literal', lexicalForm: 'one' }, nil)), fault('b1'));
checkEqual('no item', read(makeCell('b1', iri('one'), nil).slice(1)), fault('b1'));
checkEqual('no end', read(makeCell('b1', iri('one'), iri('other'))), fault('b1'));
checkEqual('another statement', read([...makeCell('b1', iri('one'), nil), { subjectTerm: blank('b1'), predicateIri: 'p', objectTerm: nil }]), fault('b1'));

finish();
