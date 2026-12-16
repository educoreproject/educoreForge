'use strict';

const makeReadSubject = require('../readSubject');
const rdfIris = require('../rdfIris.json');
const { checkEqual, finish } = require('../../../../test/testKit');

const sourceProfile = {
	headerTypeIri: 'o:Header',
	borrowedNodeKind: { role: 'DmeSupport', perStandardLabel: 'Borrowed' },
	nodeKindByTypeIri: {
		'o:Header': { role: 'DmeSupport', perStandardLabel: 'Header' },
		'o:Class': { role: 'DmeClass', perStandardLabel: 'Class' },
		'o:Property': { role: 'DmeProperty', perStandardLabel: 'Property' },
	},
	nodeKindByPredicateIri: { 'o:prefix': { role: 'DmeSupport', perStandardLabel: 'Prefix' } },
	carriedTypeIriList: ['o:Individual'],
	readingByPredicateIri: {
		'o:label': { text: { carriedName: 'label', datatypeIri: 'o:text', languageTag: 'en' } },
		'o:edge': { text: { carriedName: 'edgeJson', datatypeIri: 'o:string', isMany: true } },
		'o:count': { text: { carriedName: 'count', datatypeIri: 'o:integer', isInteger: true } },
		'o:prefix': { text: { carriedName: 'prefix', datatypeIri: 'o:string' } },
		'o:parent': { link: { edgeType: 'SUBCLASS_OF' } },
		'o:range': { link: { edgeType: 'REFERENCES', hasLocator: true, mayBeOutside: true }, list: { carriedName: 'rangeJson' } },
		'o:seeAlso': { link: { mayBeOutside: true } },
	},
};
const { readSubject } = makeReadSubject({
	sourceProfile,
	namedByIri: { 'v:size': { isOwn: true }, 'v:Unit': { isOwn: true }, 'w:length': { isOwn: false } },
});

const iri = (predicateIri, objectIri) => ({ predicateIri, lineNumber: 5, objectTerm: { termKind: 'iri', iri: objectIri } });
const text = (predicateIri, lexicalForm, datatypeIri, languageTag) => ({
	predicateIri,
	lineNumber: 6,
	objectTerm: { termKind: 'literal', lexicalForm, datatypeIri, languageTag },
});
const list = (predicateIri, blankNodeLabel) => ({ predicateIri, lineNumber: 7, objectTerm: { termKind: 'blankNode', blankNodeLabel } });
const read = (statementList, subjectIri = 'v:size') =>
	readSubject({ subjectIri, statementList, itemIriListByLabel: { b1: ['x', 'y'] } });
const aClass = iri(rdfIris.type, 'o:Class');

checkEqual(
	'each kind of statement',
	read([
		aClass,
		iri(rdfIris.type, 'o:Individual'),
		iri(rdfIris.inScheme, 'v:Scheme'),
		text('o:label', 'Size', 'o:text', 'en'),
		text('o:edge', 'b', 'o:string'),
		text('o:edge', 'a', 'o:string'),
		text('o:count', '2', 'o:integer'),
		iri('o:parent', 'v:Unit'),
		iri('o:range', 'v:Unit'),
		iri('o:seeAlso', 'http://b'),
		iri('o:range', 'http://c'),
		iri('o:seeAlso', 'http://a'),
		list('o:range', 'b1'),
	]),
	{
		nodeKind: { role: 'DmeClass', perStandardLabel: 'Class' },
		isHeader: false,
		propertyByName: {
			rdfTypeList: '["o:Class","o:Individual"]',
			label: 'Size',
			edgeJson: '["a","b"]',
			count: 2,
			rangeJson: '["x","y"]',
			crossRefs: JSON.stringify([
				{ raw: 'http://c', locator: 'o:range' },
				{ raw: 'http://a', locator: 'o:seeAlso' },
				{ raw: 'http://b', locator: 'o:seeAlso' },
			]),
		},
		linkList: [
			{ edgeType: 'SUBCLASS_OF', toIri: 'v:Unit' },
			{ edgeType: 'REFERENCES', toIri: 'v:Unit', edgeProperties: { locator: 'o:range' } },
		],
		schemeIriList: ['v:Scheme'],
		faultList: [],
	},
);

const labelOf = (...request) => read(...request).nodeKind.perStandardLabel;
checkEqual('a term of another vocabulary, whatever its type', labelOf([aClass], 'w:length'), 'Borrowed');
checkEqual('a subject without a type', labelOf([text('o:prefix', 'a', 'o:string')]), 'Prefix');
checkEqual('a header', [read([iri(rdfIris.type, 'o:Header')], 'w:length')].map(({ nodeKind, isHeader }) => [nodeKind.perStandardLabel, isHeader]), [['Header', true]]);

const faultTable = [
	['nothing says what it is', [], '0 of its statements decide the kind of node, not one'],
	['two kinds', [aClass, iri(rdfIris.type, 'o:Property')], '2 of its statements decide the kind of node, not one'],
	['an unknown type', [aClass, iri(rdfIris.type, 'o:New')], "the type o:New isn't in the profile"],
	['an unknown predicate', [aClass, iri('o:new', 'x')], "line 5: o:new with a link isn't in the profile"],
	['a text where links are read', [aClass, text('o:parent', 'a', 'o:string')], "line 6: o:parent with a text isn't in the profile"],
	['another language', [aClass, text('o:label', 'a', 'o:text', 'fr')], 'line 6: o:label has another datatype or language than the profile says'],
	['another datatype', [aClass, text('o:edge', 'a', 'o:date')], 'line 6: o:edge has another datatype or language than the profile says'],
	['a count that is no number', [aClass, text('o:count', 'two', 'o:integer')], 'line 6: o:count has another datatype or language than the profile says'],
	['a link to nothing', [aClass, iri('o:parent', 'v:Gone')], "line 5: o:parent links to v:Gone, which the files don't describe"],
	['a link without an edge type', [aClass, iri('o:seeAlso', 'v:Unit')], 'line 5: o:seeAlso links to v:Unit, and the profile has no edge type for it'],
	['a blank node that starts no list', [aClass, list('o:range', 'b9')], "line 7: o:range has a blank node that isn't the start of a list"],
	['two labels', [aClass, text('o:label', 'a', 'o:text', 'en'), text('o:label', 'b', 'o:text', 'en')], 'it has label twice'],
];
faultTable.forEach(([what, statementList, fault]) => checkEqual(what, read(statementList).faultList, [`v:size: ${fault}`]));

finish();
