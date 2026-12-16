'use strict';

const parseTurtle = require('../parseTurtle');
const { checkEqual, checkTrue, finish } = require('../../../../test/testKit');

const rdf = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const xsd = 'http://www.w3.org/2001/XMLSchema#';
const iri = (text) => ({ termKind: 'iri', iri: text });
const literal = (lexicalForm, datatypeIri) => ({ termKind: 'literal', lexicalForm, datatypeIri });
const blankNode = (blankNodeLabel) => ({ termKind: 'blankNode', blankNodeLabel });
const statement = (lineNumber, subjectTerm, predicateIri, objectTerm) => ({ subjectTerm, predicateIri, objectTerm, lineNumber });

// --------------------------------------------------
// TEN STATEMENTS, AND A COLLECTION

const red = iri('urn:x#red');
const turtleText = String.raw`# a comment, with "quotes" and <brackets>
@prefix x: <urn:x#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

x:red a x:Colour ; # another comment
	x:label "red"@en, "röt \"1\"\n"@de-AT ;
	x:note """two
lines, "quoted" """ ;
	x:order 1, -2 ;
	x:warm true ;
	x:since "2020"^^xsd:gYear ;
.
<urn:y> x:see <http://x.org/a.b#c>, x:a.b.
<urn:y> x:mix (x:red "blue").
<urn:y> x:none ().
`;

checkEqual('the whole text', parseTurtle({ turtleText }), {
	err: '',
	iriByPrefix: { x: 'urn:x#', xsd },
	statementList: [
		statement(5, red, `${rdf}type`, iri('urn:x#Colour')),
		statement(6, red, 'urn:x#label', { ...literal('red', `${rdf}langString`), languageTag: 'en' }),
		statement(6, red, 'urn:x#label', { ...literal('röt "1"\n', `${rdf}langString`), languageTag: 'de-AT' }),
		statement(7, red, 'urn:x#note', literal('two\nlines, "quoted" ', `${xsd}string`)),
		statement(9, red, 'urn:x#order', literal('1', `${xsd}integer`)),
		statement(9, red, 'urn:x#order', literal('-2', `${xsd}integer`)),
		statement(10, red, 'urn:x#warm', literal('true', `${xsd}boolean`)),
		statement(11, red, 'urn:x#since', literal('2020', `${xsd}gYear`)),
		statement(13, iri('urn:y'), 'urn:x#see', iri('http://x.org/a.b#c')),
		statement(13, iri('urn:y'), 'urn:x#see', iri('urn:x#a.b')),
		statement(14, blankNode('b0'), `${rdf}first`, red),
		statement(14, blankNode('b0'), `${rdf}rest`, blankNode('b1')),
		statement(14, blankNode('b1'), `${rdf}first`, literal('blue', `${xsd}string`)),
		statement(14, blankNode('b1'), `${rdf}rest`, iri(`${rdf}nil`)),
		statement(14, iri('urn:y'), 'urn:x#mix', blankNode('b0')),
		statement(15, iri('urn:y'), 'urn:x#none', iri(`${rdf}nil`)),
	],
});
const twoCollections = parseTurtle({ turtleText: '<urn:a> <urn:b> (1), (2) .' }).statementList;
checkEqual(
	'each collection has blank nodes of its own',
	twoCollections.filter(({ predicateIri }) => predicateIri === 'urn:b').map(({ objectTerm }) => objectTerm),
	[blankNode('b0'), blankNode('b1')],
);
checkEqual('an empty file', parseTurtle({ turtleText: '\n# nothing\n' }).statementList, []);

// --------------------------------------------------
// WHAT IT CAN'T READ: the line after the prefix, the start of the error

const faultTable = [
	['x:a x:b [ x:c 1 ] .', 'line 2: not in the Turtle this reads: "[ x:c'],
	['x:a x:b _:c .', 'line 2: not in the Turtle this reads: "_:c'],
	["x:a x:b 'c' .", `line 2: not in the Turtle this reads: "'c'`],
	['x:a x:b 1.5 .', 'line 2: not in the Turtle this reads: "1.5'],
	['x:a x:b <c> .', 'line 2: not in the Turtle this reads: "<c>'],
	['x:a x:b "\\q" .', 'line 2: not in the Turtle this reads: "\\"\\\\q'],
	['x:a x:b x:c%20d .', 'line 2: not in the Turtle this reads: "x:c%20d'],
	['x:a x:b "c .\n', 'line 2: not in the Turtle this reads: "\\"c .'],
	['x:a x:b y:c .', 'line 2: expected a declared prefix, found y:c'],
	['x:a x:b x:c x:d .', 'line 2: expected ., found x:d'],
	['x:a x:b x:c', 'line 2: expected ., found the end of the file'],
	['x:a x:b (x:c', 'line 2: expected an IRI or a prefixed name, found the end of the file'],
	['x:a x:b .', 'line 2: expected an IRI or a prefixed name, found .'],
	['x:a "b" x:c .', 'line 2: expected an IRI or a prefixed name, found b'],
	['"a" x:b x:c .', 'line 2: expected an IRI or a prefixed name, found a'],
	['@prefix x: <urn:z> .', 'line 2: expected a prefix not declared before, found x:'],
	['@prefix y: x:a .', 'line 2: expected an IRI, found x:a'],
];

faultTable.forEach(([line, fault]) => {
	const { err, statementList } = parseTurtle({ turtleText: `@prefix x: <urn:x#> .\n${line}` });
	checkEqual(line, err.slice(0, fault.length), fault);
	checkTrue(`${line}: no statements`, statementList === undefined);
});

finish();
