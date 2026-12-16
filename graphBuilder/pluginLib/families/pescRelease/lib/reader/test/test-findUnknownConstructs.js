'use strict';

const { parseXmlTree } = require('../../../../../readers/lib/parseXmlTree');
const { findUnknownConstructs } = require('../findUnknownConstructs');
const { checkEqual, finish } = require('../../../../../../test/testKit');

const faultsOf = (definitionText) =>
	findUnknownConstructs(parseXmlTree({ xmlText: `<xs:schema targetNamespace="n" any="1">\n${definitionText}\n</xs:schema>` }));

const inSequence = (particleText) => `<xs:complexType name="T"><xs:sequence>\n${particleText}\n</xs:sequence></xs:complexType>`;

checkEqual('all known', faultsOf(`<!-- log -->${inSequence('<!-- note --><xs:element name="E" type="t"/><xs:any/>')}`), []);

checkEqual('a tag', faultsOf('<xs:include/>'), ['line 2, xs:include: unknown in the xs:schema of line 1']);
checkEqual('a tag deep inside', faultsOf(inSequence('<xs:all/>')), ['line 3, xs:all: unknown in the xs:sequence of line 2']);
checkEqual('an attribute', faultsOf(inSequence('<xs:element name="E" id="1"/>')), [
	"line 3, xs:element: attribute 'id' is unknown here",
]);
checkEqual('a missing attribute', faultsOf('<xs:import/>'), ["line 2, xs:import: attribute 'namespace' is absent or empty"]);
checkEqual('an empty name', faultsOf('<xs:complexType name=""/>'), ["line 2, xs:complexType: attribute 'name' is absent or empty"]);
checkEqual(
	'only a code may be empty',
	faultsOf('<xs:simpleType name="S"><xs:restriction base="b"><xs:enumeration value=""/><xs:pattern value=""/></xs:restriction></xs:simpleType>'),
	["line 2, xs:pattern: attribute 'value' is absent or empty"],
);
checkEqual('nothing in it', faultsOf('<xs:group name="G"/><xs:complexType name="T"><xs:complexContent/></xs:complexType>'), [
	'line 2, xs:group: no xs:sequence or xs:choice in it',
	'line 2, xs:complexContent: no xs:restriction or xs:extension in it',
]);
checkEqual('the same tag, known by where it stands', faultsOf('<xs:element name="E" minOccurs="0"/>'), [
	"line 2, xs:element: attribute 'minOccurs' is unknown here",
]);
checkEqual('values that mean nothing', faultsOf(inSequence('<xs:element name="E" minOccurs="few" maxOccurs="unbounded" nillable="yes"/>')), [
	"line 3, xs:element: 'few' is no value of 'minOccurs'",
	"line 3, xs:element: 'yes' is no value of 'nillable'",
]);
checkEqual('text', faultsOf(inSequence('stray')), ["line 2, xs:sequence: text 'stray' is unknown here"]);
checkEqual('a comment that precedes no element', faultsOf(inSequence('<xs:any/><!-- lost -->')), [
	"line 2, xs:sequence: comment 'lost' stands where none is read",
]);
checkEqual(
	'a facet twice',
	faultsOf('<xs:simpleType name="S"><xs:restriction base="b"><xs:length value="1"/>\n<xs:length value="2"/></xs:restriction></xs:simpleType>'),
	['line 3, xs:length: a second one in the xs:restriction of line 2'],
);
checkEqual('not a schema', findUnknownConstructs(parseXmlTree({ xmlText: '<html/>' })), [
	"line 1, html: the file's element is not xs:schema",
]);

finish();
