'use strict';

const makeReadTerm = require('../readTerm');
const { checkEqual, finish } = require('../../../../test/testKit');

const typeIri = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const termProfile = {
	namespaceIri: 'v:',
	nodeKindByTypeIri: {
		'o:Class': { role: 'DmeClass', perStandardLabel: 'VClass' },
		'o:Property': { role: 'DmeProperty', perStandardLabel: 'VProperty' },
	},
	carriedTypeIriList: ['o:Agent'],
	valueKindByName: { english: { termKind: 'literal', languageTag: 'en' }, iri: { termKind: 'iri' } },
	readingByPredicateIri: {
		'o:label': { carriedName: 'label', valueKind: 'english' },
		'o:definedBy': { carriedName: 'isDefinedBy', valueKind: 'iri' },
		'o:parent': { edgeType: 'SUBCLASS_OF' },
		'o:range': { edgeType: 'REFERENCES', hasLocator: true },
		'o:seeAlso': {},
	},
	knownMistakeList: [{ mistakeId: 'E1', subjectIri: 'v:size', predicateIri: 'o:range', objectIri: 'v:Gone' }],
};
const { readTerm } = makeReadTerm({ termProfile });

const iri = (predicateIri, objectIri) => ({ predicateIri, lineNumber: 7, objectTerm: { termKind: 'iri', iri: objectIri } });
const text = (predicateIri, lexicalForm, languageTag = 'en') => ({
	predicateIri,
	lineNumber: 8,
	objectTerm: { termKind: 'literal', lexicalForm, languageTag },
});
const read = (...statementList) => readTerm({ subjectIri: 'v:size', statementList });

checkEqual(
	'each kind of statement',
	read(
		iri(typeIri, 'o:Class'),
		iri(typeIri, 'o:Agent'),
		text('o:label', 'Size'),
		iri('o:definedBy', 'v:'),
		iri('o:seeAlso', 'http://b'),
		iri('o:seeAlso', 'http://a'),
		iri('o:parent', 'v:Measure'),
		iri('o:parent', 'o:Thing'),
		iri('o:range', 'v:Unit'),
		iri('o:range', 'v:Gone'),
	),
	{
		role: 'DmeClass',
		perStandardLabel: 'VClass',
		propertyByName: {
			label: 'Size',
			isDefinedBy: 'v:',
			rdfTypeList: '["o:Agent","o:Class"]',
			crossRefs: JSON.stringify([
				{ raw: 'o:Thing', locator: 'o:parent' },
				{ raw: 'http://a', locator: 'o:seeAlso' },
				{ raw: 'http://b', locator: 'o:seeAlso' },
			]),
			sourceErratum: 'E1',
		},
		linkList: [
			{ edgeType: 'SUBCLASS_OF', toIri: 'v:Measure' },
			{ edgeType: 'REFERENCES', toIri: 'v:Unit', edgeProperties: { locator: 'o:range' } },
		],
		mistakeIdList: ['E1'],
		faultList: [],
	},
);

const faultTable = [
	['no type', [], '0 of its types decide the kind of node, not one'],
	['two deciding types', [iri(typeIri, 'o:Class'), iri(typeIri, 'o:Property')], '2 of its types decide the kind of node, not one'],
	['an unknown type', [iri(typeIri, 'o:Class'), iri(typeIri, 'o:New')], "the type o:New isn't in the profile"],
	['an unknown predicate', [iri(typeIri, 'o:Class'), text('o:new', 'a')], "line 8: o:new isn't in the profile"],
	['another language', [iri(typeIri, 'o:Class'), text('o:label', 'a', 'fr')], 'line 8: o:label has another kind of value than english'],
	['a text for a link', [iri(typeIri, 'o:Class'), text('o:parent', 'a')], "line 8: o:parent has a value that isn't an IRI"],
	[
		'a link of our own without an edge type',
		[iri(typeIri, 'o:Class'), iri('o:seeAlso', 'v:Unit')],
		'line 7: o:seeAlso links to v:Unit, and the profile has no edge type for it',
	],
	['two labels', [iri(typeIri, 'o:Class'), text('o:label', 'a'), text('o:label', 'b')], 'it has label twice'],
];
faultTable.forEach(([what, statementList, fault]) => checkEqual(what, read(...statementList).faultList, [`v:size: ${fault}`]));

finish();
