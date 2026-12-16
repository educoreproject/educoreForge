'use strict';

// The nodes and edges of a release typed by hand: a message file, a library and one donor.

const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../../test/testKit');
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
const libraryFileWith = (request) =>
	schemaFileFrom({ fileName: 'Main.xsd', namespace: libraryNamespace, definitionText: libraryText(request) });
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
		addEdge: ({ edgeType, fromStableId, toStableId }) => edgeList.push(`${fromStableId} ${edgeType} ${toStableId}`),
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

const { err, nodeById, edgeList, sequenceGroups } = buildWith({ donorSchemaFileList: [donorFile] });
checkEqual('no error', err, '');

const person = `note:type/${libraryNamespace}#PersonType`;
const stateCodeList = `note:codeList/${libraryNamespace}#StateCodeType`;
const stateElement = `${person}/el/1:StateCode`;
const shadeList = `${person}/el/2:Shade/anon`;
const noteType = 'note:type/urn:org:pesc:message:Note:v1.0.0#NoteType';

// --------------------------------------------------
// THE RELEASE AND ITS FILES

const release = nodeById.get('note:release');
checkEqual('the label and role of the release', [release.perStandardLabel, release.role], ['NoteRelease', 'DmeSupport']);
checkEqual('the change log is the message file\'s', release.carriedProperties.rootChangeLogLineList, [' first log line ']);
checkTrue('an empty list is left out', !('librariesNamed' in release.carriedProperties));
checkTrue('a file is below the root', edgeList.includes(`note:root HAS_SUPPORT note:file/${libraryNamespace}`));

checkEqual(
	'an attribute with a prefix has its namespace',
	JSON.parse(nodeById.get('note:file/urn:org:pesc:message:Note:v1.0.0').carriedProperties.schemaAttributeList)['{urn:v}minVersion'],
	'1.1',
);

// --------------------------------------------------
// AN ELEMENT

const stateNode = nodeById.get(stateElement);
const stateProperties = stateNode.carriedProperties;
checkEqual('its parent and path', stateNode.structural, { parentId: person, path: stateElement.slice('note:'.length) });
checkEqual(
	'a borrowed text comes before the type\'s',
	[stateProperties.effectiveDocumentation, stateProperties.documentationSource],
	['Where a person lives.', 'borrowed'],
);
checkTrue('a borrowed text is no description', !('description' in stateNode));
checkEqual(
	'without a donor the type\'s text is used',
	buildWith({ donorSchemaFileList: [] }).nodeById.get(stateElement).carriedProperties.documentationSource,
	'type',
);
const senderNode = nodeById.get(`${noteType}/el/1:Sender`);
checkEqual(
	'its own text comes first',
	[senderNode.description, senderNode.carriedProperties.effectiveDocumentation, senderNode.carriedProperties.documentationSource],
	['Who wrote it.', 'Who wrote it.', 'own'],
);
checkEqual('its code list', [stateProperties.codeListName, stateProperties.codeListDocumentation], ['StateCodeType', 'The states.']);
checkEqual('where it stands', stateProperties.occurrenceSectionList, ['Note/Reader/StateCode', 'Note/Sender/StateCode']);
checkEqual('how often', stateProperties.contextPathCount, 2);
checkTrue('its type', edgeList.includes(`${stateElement} HAS_OPTION_SET ${stateCodeList}`));

// --------------------------------------------------
// TYPES AND CODES

checkTrue('a derived type', edgeList.includes(`${stateCodeList} SUBCLASS_OF note:dataType/${libraryNamespace}#ShortType`));
checkEqual('the description of a type is its text', nodeById.get(stateCodeList).description, 'The states.');
checkEqual('a type without a name', [nodeById.get(shadeList).role, nodeById.get(shadeList).structural.owningName], ['DmeOptionSet', 'Shade']);
checkTrue('nor has it a name property', !('name' in nodeById.get(shadeList)));
checkEqual('a code that ends in a space', nodeById.get(`${shadeList}/code/1:dark%20`).name, 'dark ');
checkEqual('the empty code', nodeById.get(`${shadeList}/code/2:`).carriedProperties.valueIsEmptyString, true);
checkTrue('has no name', !('name' in nodeById.get(`${shadeList}/code/2:`)));
checkEqual('an attribute', nodeById.get(`note:type/${libraryNamespace}#LetterType/attr/1:kind`).carriedProperties.useAsWritten, 'required');
checkIncludes(
	'an attribute the document reaches',
	buildWith({ donorSchemaFileList: [], libraryFile: libraryFileWith({ personAttribute: kindAttribute }) }).err,
	'#PersonType/attr/1:kind, and it would get no occurrence',
);
checkEqual('a data type nothing reaches', nodeById.get(`note:dataType/${libraryNamespace}#ShortType`).carriedProperties.reachableFromRoot, false);

checkTrue(
	'a type that uses a group',
	edgeList.includes(`note:type/${libraryNamespace}#LetterType REFERENCES note:group/${libraryNamespace}#DateGroup`),
);
checkTrue(
	'an element that may stand for another',
	edgeList.includes(`note:element/${libraryNamespace}#Postcard REFERENCES note:element/${libraryNamespace}#Letter`),
);

// --------------------------------------------------
// OCCURRENCES AND ORDER

const occurrenceList = [...nodeById.values()].filter(({ role }) => role === 'DmeInstance');
checkEqual(
	'every place an element can stand',
	occurrenceList.map(({ structural }) => structural.path).sort(),
	['Note/Reader', 'Note/Reader/Shade', 'Note/Reader/StateCode', 'Note/Sender', 'Note/Sender/Shade', 'Note/Sender/StateCode'],
);
const statePlace = `${stateElement}/at/Note/Sender/StateCode`;
checkTrue('an element has its occurrences', edgeList.includes(`${stateElement} HAS_INSTANCE ${statePlace}`));
checkTrue('a place has its parts', edgeList.includes(`${noteType}/el/1:Sender/at/Note/Sender HAS_CHILD ${statePlace}`));
checkEqual('the order of a sequence counts', sequenceGroups[`${noteType}#elements`].orderSemantics, 'normative');
checkEqual('that of a choice doesn\'t', sequenceGroups[`${person}#elements`], {
	members: [stateElement, `${person}/el/2:Shade`],
	orderSemantics: 'document',
});
checkTrue('no node is made without its parent', [...nodeById.values()].every(({ structural: { parentId } }) => parentId === 'note:root' || nodeById.has(parentId)));

finish();
