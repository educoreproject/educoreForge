'use strict';

const { parseXmlTree } = require('../../../../../readers/lib/parseXmlTree');
const { describeSchema } = require('../describeSchema');
const { checkEqual, checkIncludes, finish } = require('../../../../../../test/testKit');

const describe = (xmlText) => describeSchema(parseXmlTree({ xmlText }));

const { err, schema } = describe(`<!-- v1 -->
<xs:schema xmlns="urn:d" xmlns:core="urn:c" targetNamespace="urn:org:pesc:sector:Books:v1.0.0" version="1">
	<xs:import namespace="urn:c"/>
	<xs:annotation><xs:documentation>About books</xs:documentation></xs:annotation>
	<!-- the shelf -->
	<xs:complexType name="ShelfType">
		<xs:annotation><xs:documentation> A shelf </xs:documentation><xs:documentation/></xs:annotation>
		<xs:complexContent>
			<xs:extension base="core:PlaceType">
				<xs:sequence maxOccurs="2">
					<!-- old -->
					<xs:element name="Room" type="RoomType" minOccurs="0"/>
					<xs:choice>
						<xs:element name="Colour">
							<xs:simpleType>
								<xs:restriction base="xs:string">
									<xs:maxLength value="4"/>
									<xs:enumeration value="Red"/>
									<xs:enumeration value=""><xs:annotation><xs:documentation>none</xs:documentation></xs:annotation></xs:enumeration>
								</xs:restriction>
							</xs:simpleType>
						</xs:element>
						<xs:group ref="PaintGroup"/>
					</xs:choice>
					<xs:any namespace="##other"/>
				</xs:sequence>
				<xs:attribute name="number" use="required"/>
			</xs:extension>
		</xs:complexContent>
	</xs:complexType>
	<xs:element name="Shelf" type="ShelfType" abstract="true"/>
</xs:schema>`);

checkEqual('no error', err, '');

// --------------------------------------------------
// THE FILE

checkEqual('the layer', schema.layer, 'sector');
checkEqual('prefixes', schema.namespaceByPrefix, { '': 'urn:d', core: 'urn:c' });
checkEqual('its other attributes', schema.schemaAttributes, {
	targetNamespace: 'urn:org:pesc:sector:Books:v1.0.0',
	version: '1',
});
checkEqual('imports', schema.imports, [{ namespaceAsWritten: 'urn:c', schemaLocationAsWritten: null, documentPosition: 1 }]);
checkEqual('annotations', schema.annotationList, [{ afterDocumentPosition: 1, documentationValues: ['About books'] }]);
checkEqual('comments', schema.commentList, [
	{ placement: 'prolog', text: ' v1 ' },
	{ placement: 'schema', beforeSchemaChildIndex: 2, text: ' the shelf ' },
]);

// --------------------------------------------------
// A DERIVED TYPE

const [shelfType, shelf] = schema.definitions;
const { content } = shelfType;
const unwritten = { minOccursAsWritten: null, maxOccursAsWritten: null };

checkEqual('the type', [shelfType.kind, shelfType.name, shelfType.documentPosition], ['complexType', 'ShelfType', 2]);
checkEqual('documentation', [content.documentation, content.documentationValues], [' A shelf ', [' A shelf ', '']]);
checkEqual('its derivation', content.derivations, [
	{
		variety: 'extension',
		contentStyle: 'complexContent',
		baseAsWritten: 'core:PlaceType',
		documentation: '',
		documentationValues: [],
		facets: {},
		enumerationValues: [],
	},
]);
checkEqual('the content model', content.contentModelShape, {
	compositor: 'sequence',
	minOccursAsWritten: null,
	maxOccursAsWritten: '2',
	particles: [
		{ element: 1 },
		{ compositor: 'choice', ...unwritten, particles: [{ element: 2 }, { groupRef: 'PaintGroup', ...unwritten }] },
		{ any: { namespaceAsWritten: '##other', processContents: null, ...unwritten } },
	],
});
checkEqual('elements of both compositors', content.elements.map(({ name, sequencePosition }) => [name, sequencePosition]), [
	['Room', 1],
	['Colour', 2],
]);
checkEqual('a comment before an element', content.elements[0].precedingCommentValues, [' old ']);
checkEqual('what is absent is null', [content.elements[0].minOccursAsWritten, content.elements[0].maxOccursAsWritten], ['0', null]);
checkEqual('attributes', content.attributes.map(({ name, useAsWritten, attributePosition }) => [name, useAsWritten, attributePosition]), [
	['number', 'required', 1],
]);

// --------------------------------------------------
// A TYPE WITHOUT A NAME, AND AN ELEMENT

const { typeVariety, body } = content.elements[1].anonymousType;
checkEqual('the inline type', [typeVariety, body.derivations[0].contentStyle], ['simpleType', 'simpleType']);
checkEqual('facets', body.derivations[0].facets, { maxLength: '4' });
checkEqual('codes, the empty one too', body.derivations[0].enumerationValues, [
	{ value: 'Red', documentation: '', documentationValues: [] },
	{ value: '', documentation: 'none', documentationValues: ['none'] },
]);
checkEqual('the element', [shelf.kind, shelf.typeAsWritten, shelf.abstractAsWritten, shelf.content, shelf.documentPosition], [
	'element',
	'ShelfType',
	'true',
	null,
	3,
]);

checkIncludes('a strange namespace', describe('<xs:schema targetNamespace="urn:x"/>').err, "targetNamespace 'urn:x'");
checkIncludes(
	'an attribute with a strange prefix',
	describe('<xs:schema targetNamespace="urn:org:pesc:core:A:v1.0.0" vc:minVersion="1.1"/>').err,
	"prefix of the attribute 'vc:minVersion'",
);

finish();
