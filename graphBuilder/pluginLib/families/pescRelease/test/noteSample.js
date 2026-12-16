'use strict';

// A release typed by hand: a message file, a library and one donor. And what the forge makes of it.

const { schemaFileFrom } = require('../lib/test/schemaFileFrom');
const makeForge = require('../makeForge');

const libraryNamespace = 'urn:org:pesc:core:Main:v1.0.0';

const messageFile = schemaFileFrom({
	fileName: 'Note.xsd',
	namespace: 'urn:org:pesc:message:Note:v1.0.0',
	extraAttributeText: `xmlns:m="${libraryNamespace}" elementFormDefault="unqualified" xmlns:v="urn:v" v:minVersion="1.1"`,
	definitionText: `<!-- first log line -->
		<xs:import namespace="${libraryNamespace}" schemaLocation="Main.xsd"/>
		<xs:element name="Note" type="NoteType"/>
		<xs:complexType name="NoteType"><xs:sequence>
			<xs:element name="Sender" type="m:PersonType">
				<xs:annotation><xs:documentation>Who wrote it.</xs:documentation></xs:annotation>
			</xs:element>
			<xs:element name="Reader" type="m:PersonType" minOccurs="0"/>
		</xs:sequence></xs:complexType>`,
});
const kindAttribute = '<xs:attribute name="kind" type="xs:string" use="required"/>';
const libraryText = ({ stateDocumentation = '', personAttribute = '' }) => `
	<xs:complexType name="PersonType"><xs:choice>
		<xs:element name="StateCode" type="StateCodeType">${stateDocumentation}</xs:element>
		<xs:element name="Shade"><xs:simpleType><xs:restriction base="xs:string">
			<xs:enumeration value="dark "/><xs:enumeration value=""/>
		</xs:restriction></xs:simpleType></xs:element>
	</xs:choice>${personAttribute}</xs:complexType>
	<xs:simpleType name="StateCodeType">
		<xs:annotation><xs:documentation>The states.</xs:documentation></xs:annotation>
		<xs:restriction base="ShortType"><xs:enumeration value="KS"/></xs:restriction>
	</xs:simpleType>
	<xs:simpleType name="ShortType"><xs:restriction base="xs:string"><xs:maxLength value="2"/></xs:restriction></xs:simpleType>
	<xs:group name="DateGroup"><xs:sequence><xs:element name="Day" type="xs:date"/></xs:sequence></xs:group>
	<xs:complexType name="LetterType"><xs:sequence><xs:group ref="DateGroup"/></xs:sequence>${kindAttribute}</xs:complexType>
	<xs:element name="Letter" type="LetterType" abstract="true"/>
	<xs:element name="Postcard" type="LetterType" substitutionGroup="Letter"/>`;
const libraryFileWith = ({ extraText = '', beforeText, afterText, ...request }) =>
	schemaFileFrom({
		fileName: 'Main.xsd',
		namespace: libraryNamespace,
		definitionText: `${libraryText(request)}${extraText}`,
		beforeText,
		afterText,
	});
const donorFile = schemaFileFrom({
	fileName: 'Main_v1.1.0.xsd',
	namespace: 'urn:org:pesc:core:Main:v1.1.0',
	definitionText: libraryText({
		stateDocumentation: '<xs:annotation><xs:documentation>Where a person lives.</xs:documentation></xs:annotation>',
	}),
});

const releaseManifest = {
	copiedFromManifest: { manifestFormat: 'format/1', sourceCorpus: { corpusDigest: 'abc' } },
	releaseEntry: {
		releaseName: 'Note_v1.0.0',
		standard: 'Note',
		version: '1.0.0',
		closureDigest: 'def',
		closureDate: '2020-01-02',
		closureDateEvidence: { datePrecision: 'day' },
		verdict: 'clean',
		pinDecisionsApplied: [],
		librariesNamed: [],
	},
};

// --------------------------------------------------
// THE GRAPH, RECORDED

const buildWith = ({ donorSchemaFileList, libraryFile = libraryFileWith({}) }) => {
	const nodeById = new Map();
	const edgeList = [];
	const graphKit = {
		makeNode: (node) => nodeById.set(node.stableId, node),
		addEdge: (edge) => edgeList.push(edge),
	};
	const forge = makeForge({ pluginLib: { completeForge: (methods) => methods } })({
		standardFacts: { standardKey: 'note', extraSourceFileList: [] },
		releaseProfile: { labelPrefix: 'Note' },
	});
	const parsed = { schemaFileList: [libraryFile, messageFile], donorSchemaFileList, releaseManifest };
	let built;
	forge.buildGraph({ parsed, graphKit }, (err, result) => {
		built = { err, ...result };
	});
	return { nodeById, edgeList, ...built };
};

module.exports = { libraryNamespace, messageFile, kindAttribute, libraryFileWith, donorFile, buildWith };
