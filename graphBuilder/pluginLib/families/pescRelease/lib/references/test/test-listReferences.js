'use strict';

const { listReferences } = require('../listReferences');
const { schemaFileFrom } = require('../../test/schemaFileFrom');
const { checkEqual, finish } = require('../../../../../../test/testKit');

const schemaFile = schemaFileFrom({
	fileName: 'a.xsd',
	namespace: 'urn:org:pesc:core:Main:v1.0.0',
	definitionText: `
		<xs:element name="Head" type="HeadType" substitutionGroup="Other"/>
		<xs:complexType name="T"><xs:complexContent><xs:extension base="BaseType">
			<xs:sequence>
				<xs:element name="Plain" type="PlainType"/>
				<xs:choice><xs:group ref="InnerGroup"/></xs:choice>
				<xs:element name="Inline"><xs:simpleType><xs:restriction base="xs:string"/></xs:simpleType></xs:element>
				<xs:any/>
			</xs:sequence>
			<xs:attribute name="number" type="NumberType"/>
		</xs:extension></xs:complexContent></xs:complexType>
		<xs:element name="Empty"/>`,
});

const referenceList = listReferences({ schemaFile });
checkEqual('every reference', referenceList.map(({ symbolSpace, writtenName }) => `${symbolSpace} ${writtenName}`).sort(), [
	'element Other',
	'group InnerGroup',
	'type BaseType',
	'type HeadType',
	'type NumberType',
	'type PlainType',
	'type xs:string',
]);
checkEqual('with the file it stands in', referenceList[0].schemaFile.fileName, 'a.xsd');

finish();
