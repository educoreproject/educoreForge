'use strict';

const { readSchemaStatements } = require('../readSchemaStatements');
const { checkEqual, checkIncludes, finish } = require('../../../../../../test/testKit');

const read = (bodyText, { before = '', after = '' } = {}) => {
	const xmlText = `${before}<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns="urn:own" xmlns:o="urn:other">${bodyText}</xs:schema>${after}`;
	const { err, statementList } = readSchemaStatements({ fileName: 'a.xsd', xmlText });
	const valueByPlace = Object.fromEntries(
		statementList.map(({ statementKey, statement }) => [
			statementKey.replace('a.xsd|', ''),
			statement.omittedKind || JSON.parse(statement.valueText),
		]),
	);
	return { err, valueByPlace };
};

checkEqual('a prefix is read as its namespace', read('<xs:element name="E" type="T"/><xs:element name="F" type="o:T" o:mark="o:T"/>'), {
	err: '',
	valueByPlace: {
		'schema[1]/element:E': { tag: 'element', attributes: [['name', 'E'], ['type', '{urn:own}T']] },
		'schema[1]/element:F': { tag: 'element', attributes: [['name', 'F'], ['type', '{urn:other}T'], ['{urn:other}mark', 'o:T']] },
		'schema[1]': { tag: 'schema', attributes: [] },
		order: ['element:E', 'element:F'],
	},
});

checkEqual(
	'where order counts, the number is that among all',
	Object.keys(read('<xs:group name="G"><xs:choice><xs:any/><xs:element/></xs:choice><xs:x/></xs:group><xs:import namespace="urn:n"/>').valueByPlace),
	[
		'schema[1]/group:G/choice[1]/1:any',
		'schema[1]/group:G/choice[1]/2:element',
		'schema[1]/group:G/choice[1]',
		'schema[1]/group:G/x[1]',
		'schema[1]/group:G',
		'schema[1]/import:urn:n',
		'schema[1]',
		'order',
	],
);

const commented = read('<xs:a/><!--one--><!--two--><xs:a/><!--three-->', { before: '<?xml version="1.0"?><!--first-->', after: '<!--last-->' });
const commentByPlace = Object.fromEntries(Object.entries(commented.valueByPlace).filter(([place]) => place.includes('comment')));
checkEqual('comments, and what they stand before', commentByPlace, {
	'outside/comment[1]': { before: 'schema[1]', text: 'first' },
	'schema[1]/comment[1]': { before: 'a[2]', text: 'one' },
	'schema[1]/comment[2]': { before: 'a[2]', text: 'two' },
	'schema[1]/comment[3]': { before: 'the end', text: 'three' },
	'outside/comment[2]': { before: 'the end', text: 'last' },
});
checkEqual('the XML declaration is left out', commented.valueByPlace['processingInstruction[1]'], 'processingInstruction');

const texts = read('<xs:annotation>\n<xs:documentation> a &lt; b<![CDATA[ & c]]> </xs:documentation></xs:annotation>stray').valueByPlace;
checkEqual('a documentation text, as it is written', texts['schema[1]/annotation[1]/documentation[1]'].text, ' a < b & c ');
checkEqual('white space elsewhere is left out', texts['whitespace[1]'], 'whitespace');
checkEqual('other text elsewhere is not', texts['schema[1]/text[1]'], { text: 'stray' });

checkEqual('a tag of another namespace', read('<o:a/>').valueByPlace['schema[1]/{urn:other}a[1]'], { tag: '{urn:other}a', attributes: [] });
checkIncludes('no XML', read('\n<xs:a>').err, 'a.xsd line 2: ');

finish();
