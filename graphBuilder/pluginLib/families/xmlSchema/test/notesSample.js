'use strict';

// Two schemas typed by hand, the profile that goes with them, and what the forge makes of them.

const fs = require('fs');
const os = require('os');
const path = require('path');

const readText = require('../../../readers/readText');
const makeForge = require('../makeForge');

// Another prefix than in the notes file, for the same namespaces.
const commonText = `<!-- before --><xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns="http://ns.example.org/common/v1/"
	targetNamespace="http://ns.example.org/common/v1/">
	<xs:simpleType name="Shade"><!-- shades -->
		<xs:annotation><xs:documentation>How dark it is.</xs:documentation></xs:annotation>
		<xs:restriction base="xs:string">
			<xs:enumeration value="dark (very)"/><xs:enumeration value="light"/><xs:enumeration value="light"/>
		</xs:restriction>
	</xs:simpleType>
	<xs:simpleType name="Short"><xs:restriction base="xs:string"><xs:maxLength value="2"/></xs:restriction></xs:simpleType>
	<xs:attributeGroup name="marks"><xs:annotation><xs:documentation>Marks on it.</xs:documentation><xs:documentation> </xs:documentation></xs:annotation><xs:attribute name="kind" type="Short"/></xs:attributeGroup>
</xs:schema><!-- after -->`;
const notesText = `<xsd:schema xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:c="http://ns.example.org/common/v1/"
	xmlns:n="http://ns.example.org/notes/v1/" xmlns:web="http://www.w3.org/1999/xhtml"
	targetNamespace="http://ns.example.org/notes/v1/">
	<xsd:import namespace="http://ns.example.org/common/v1/" schemaLocation="http://ns.example.org/common.xsd"/>
	<xsd:import namespace="http://www.w3.org/1999/xhtml" schemaLocation="nowhere.xsd"/>
	<xsd:element name="Note" type="n:NoteType"/>
	<xsd:complexType name="NoteType">
		<xsd:annotation><xsd:documentation>A short letter.</xsd:documentation><xsd:documentation>Or a long one.</xsd:documentation></xsd:annotation>
		<xsd:sequence><!-- in order -->
			<xsd:element name="Shade" type="c:Shade" minOccurs="0"/>
			<xsd:element name="Body" type="web:div"/>
			<xsd:element ref="n:Note"/>
			<xsd:element name="Sender"><xsd:complexType><xsd:attributeGroup ref="c:marks"/></xsd:complexType></xsd:element>
		</xsd:sequence>
		<xsd:attribute name="size"><xsd:simpleType><xsd:restriction base="xsd:string"><xsd:enumeration value="A4"/></xsd:restriction></xsd:simpleType></xsd:attribute>
	</xsd:complexType>
	<xsd:complexType name="LetterType"><xsd:complexContent><xsd:extension base="n:NoteType"/></xsd:complexContent></xsd:complexType>
</xsd:schema>`;

const xmlSchemaProfile = {
	schemaSetList: [
		{ schemaSetName: 'Notes', entryFileList: ['notes/notes.xsd'] },
		{ schemaSetName: 'Common', entryFileList: ['common.xsd'] },
	],
	filePathByLocation: { 'http://ns.example.org/common.xsd': 'common.xsd' },
	foreignNamespaceList: [{ namespace: 'http://www.w3.org/1999/xhtml', reason: 'not ours' }],
	excludedFileList: [{ filePath: 'service.wsdl', reason: 'no data' }],
	labelByNodeKind: {
		schemaFile: 'NotesFile',
		class: 'NotesType',
		property: 'NotesField',
		optionSet: 'NotesOptionSet',
		optionValue: 'NotesValue',
		support: 'NotesSupport',
	},
};

// --------------------------------------------------
// READ AND BUILD

const pluginLib = { readText, completeForge: (methods) => methods };

// Writes the files in a folder of their own.
const makeSourceFolder = ({ textByPath = {} }) => {
	const sourcePath = fs.mkdtempSync(path.join(os.tmpdir(), 'xmlSchema-'));
	fs.mkdirSync(path.join(sourcePath, 'notes'));
	const allTextByPath = { 'common.xsd': commonText, 'notes/notes.xsd': notesText, 'service.wsdl': 'no XML', ...textByPath };
	Object.entries(allTextByPath).forEach(([filePath, text]) => fs.writeFileSync(path.join(sourcePath, filePath), text));
	return { sourcePath, remove: () => fs.rmSync(sourcePath, { recursive: true }) };
};

const readAndBuild = ({ textByPath, changedProfile = {} }, callback) => {
	const { sourcePath, remove } = makeSourceFolder({ textByPath });

	const nodeById = new Map();
	const edgeList = [];
	const graphKit = {
		rootStableId: 'notes:root',
		makeNode: (node) => nodeById.set(node.stableId, node),
		addOptionValue: (value) => nodeById.set(value.optionValueStableId, value),
		addEdge: (edge) => edgeList.push(edge),
	};
	const forge = makeForge({ pluginLib })({
		standardFacts: { standardKey: 'notes' },
		xmlSchemaProfile: { ...xmlSchemaProfile, ...changedProfile },
	});
	forge.readSource({ sourcePath }, (readError, result) => {
		remove();
		if (readError) {
			callback(readError, {});
			return;
		}
		forge.buildGraph({ ...result, graphKit }, (err) => callback(err, { nodeById, edgeList }));
	});
};

module.exports = { commonText, notesText, xmlSchemaProfile, makeSourceFolder, readAndBuild };
