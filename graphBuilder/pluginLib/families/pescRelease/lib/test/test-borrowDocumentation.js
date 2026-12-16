'use strict';

const { makeDocumentationBorrower } = require('../borrowDocumentation');
const { schemaFileFrom } = require('./schemaFileFrom');
const { checkEqual, finish } = require('../../../../../test/testKit');

const library = 'urn:org:pesc:core:CoreMain';
const placeType = ({ documentation, maxOccurs = '1' }) => `<xs:complexType name="PlaceType"><xs:sequence>
	<xs:element name="City" type="CityType" maxOccurs="${maxOccurs}">
		<xs:annotation><xs:documentation>${documentation}</xs:documentation></xs:annotation>
	</xs:element>
</xs:sequence></xs:complexType>`;
const edition = (version, content, name = library) =>
	schemaFileFrom({ fileName: `${version}.xsd`, namespace: `${name}:v${version}`, definitionText: placeType(content) });

const ownFile = edition('1.9.0', { documentation: '' });
const borrowFrom = (donorSchemaFileList) =>
	makeDocumentationBorrower({ donorSchemaFileList }).borrowDocumentation({
		schemaFile: ownFile,
		definition: ownFile.definitions[0],
		elementName: 'City',
	});
const borrowedText = (donorSchemaFileList) => (borrowFrom(donorSchemaFileList) || { borrowedDocumentation: null }).borrowedDocumentation;

const middle = edition('1.10.0', { documentation: 'middle' });
const latest = edition('1.11.0', { documentation: 'latest' });

checkEqual('from the latest', borrowedText([middle, latest]), 'latest');
checkEqual('whose it is', JSON.parse(borrowFrom([middle]).borrowedFrom), {
	donorNamespace: 'urn:org:pesc:core:CoreMain:v1.10.0',
	donorFileName: '1.10.0.xsd',
	donorFileSha256: 'sha of 1.10.0.xsd',
	donorOwningTypeName: 'PlaceType',
});
checkEqual('not from one without text', borrowedText([middle, edition('1.12.0', { documentation: ' ' })]), 'middle');
checkEqual('not from another structure', borrowedText([middle, edition('1.12.0', { documentation: 'x', maxOccurs: '2' })]), 'middle');
checkEqual('not from an earlier edition', borrowedText([edition('1.8.0', { documentation: 'old' })]), null);
checkEqual('not from the same edition', borrowedText([edition('1.9.0', { documentation: 'same' })]), null);
checkEqual('not from another library', borrowedText([edition('1.10.0', { documentation: 'x' }, 'urn:org:pesc:sector:Other')]), null);

finish();
