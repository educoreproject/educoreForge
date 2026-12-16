'use strict';

// A folder of two schemas typed by hand, read and built, and the same folder with one fault at a time.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { commonText, notesText, readAndBuild } = require('./notesSample');
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../../test/testKit');

const taskList = new taskListPlus();

// --------------------------------------------------
// THE GRAPH

const noteType = 'notes:type/ns.example.org/notes/v1#NoteType';
const shadeSet = 'notes:type/ns.example.org/common/v1#Shade';

taskList.push((args, next) => {
	readAndBuild({}, (err, { nodeById, edgeList }) => {
		checkEqual('no error', err, '');
		const propertiesOf = (stableId) => nodeById.get(stableId).carriedProperties;
		const structureOf = (stableId) => JSON.parse(propertiesOf(stableId).xsdStructureList);
		const hasEdge = (fromStableId, edgeType, toStableId) =>
			edgeList.some((edge) => edge.edgeType === edgeType && edge.fromStableId === fromStableId && edge.toStableId === toStableId);

		checkEqual('files', [...nodeById.values()].filter(({ perStandardLabel }) => perStandardLabel === 'NotesFile').map(({ name }) => name), [
			'common.xsd',
			'notes/notes.xsd',
		]);
		checkEqual('the sets that use a file', propertiesOf('notes:schemaFile/common.xsd').schemaSetNameList, '["Common","Notes"]');
		checkEqual('a comment before the schema', structureOf('notes:schemaFile/common.xsd')[0], {
			locator: '/',
			construct: 'comment',
			placement: 'prolog',
			commentIndex: 0,
			commentText: ' before ',
		});

		checkEqual('a type\'s texts', nodeById.get(noteType).description, 'A short letter.\nOr a long one.');
		checkTrue('a type is below the root', hasEdge('notes:root', 'HAS_CLASS', noteType));
		checkEqual(
			'what is no node stays with its type, in order',
			structureOf(noteType).map(({ construct }) => construct),
			['annotation', 'documentation', 'documentation', 'compositor', 'comment'],
		);

		const shade = nodeById.get(`${noteType}/el/Shade`);
		checkEqual('a field', [shade.structural, shade.carriedProperties.minOccurs, shade.carriedProperties.contextText], [
			{ parentId: noteType, path: 'NoteType.Shade', owningName: 'NoteType' },
			'0',
			'NoteType.Shade',
		]);
		checkEqual('its codes', shade.carriedProperties.optionValueNameList, '["dark (very)","light"]');
		checkEqual('its owner\'s text', shade.carriedProperties.owningTypeDescription, 'A short letter.\nOr a long one.');
		checkTrue('its type', hasEdge(`${noteType}/el/Shade`, 'HAS_OPTION_SET', shadeSet));
		checkEqual('codes written inside the field', propertiesOf(`${noteType}/attr/size`).optionValueNameList, '["A4"]');
		checkTrue('their set', hasEdge(`${noteType}/attr/size`, 'HAS_OPTION_SET', `${noteType}/attr/size/anon`));

		checkEqual('a comment at the start of a type', structureOf(shadeSet)[0].commentText, ' shades ');
		checkTrue('a code\'s ID', nodeById.has(`${shadeSet}/code/dark%20%28very%29`));
		checkEqual(
			'a code listed twice is one node, and the second is kept as structure',
			structureOf(shadeSet).filter(({ construct }) => construct === 'enumeration').map(({ locator }) => locator),
			['/schema/simpleType[1]/restriction[1]/enumeration[3]'],
		);
		checkEqual('a foreign type is only written down', [
			propertiesOf(`${noteType}/el/Body`).typeQName,
			edgeList.filter(({ fromStableId }) => fromStableId === `${noteType}/el/Body`).length,
		], ['web:div', 0]);
		checkTrue('a reference', hasEdge(`${noteType}/elRef/Note`, 'REFERENCES', 'notes:element/ns.example.org/notes/v1#Note'));
		checkTrue(
			'a reference inside a type without a name leaves that type',
			hasEdge(`${noteType}/el/Sender/anon`, 'REFERENCES', 'notes:attributeGroup/ns.example.org/common/v1#marks'),
		);
		checkEqual('a base', edgeList.find(({ edgeType, toStableId }) => edgeType === 'SUBCLASS_OF' && toStableId === noteType).edgeProperties, {
			referenceConstruct: 'base',
			writtenQName: 'n:NoteType',
			atLocator: '/schema/complexType[2]/complexContent[1]/extension[1]',
			derivationVariety: 'extension',
		});
		next('', args);
	});
});

// --------------------------------------------------
// ONE FAULT AT A TIME

const checkRefused = (what, request, part) =>
	taskList.push((args, next) => {
		readAndBuild(request, (err) => {
			checkIncludes(what, err, part);
			next('', args);
		});
	});
const changeNotes = (from, to) => ({ textByPath: { 'notes/notes.xsd': notesText.replace(from, to) } });

checkRefused('a file no set uses', { textByPath: { 'spare.xsd': commonText } }, 'no schema set uses spare.xsd');
checkRefused('a location that leads nowhere', { changedProfile: { filePathByLocation: {} } }, 'leads to no file');
checkRefused(
	'a location that leads to another namespace',
	changeNotes('namespace="http://ns.example.org/common/v1/"', 'namespace="http://ns.example.org/common/v2/"'),
	'which has another namespace',
);
checkRefused('an unknown tag', changeNotes('<xsd:sequence>', '<xsd:sequence><xsd:key/>'), 'notes/notes.xsd line 9: <xsd:key>');
checkRefused('a tag of another namespace', changeNotes('<xsd:sequence>', '<xsd:sequence><web:any/>'), "<web:any> isn't known here");
checkRefused('a value that means nothing', changeNotes('minOccurs="0"', 'minOccurs="few"'), "'few' is no value of 'minOccurs'");
checkRefused('an unknown attribute', changeNotes('minOccurs="0"', 'id="x"'), "unknown attribute 'id'");
checkRefused('a definition without a name', changeNotes(' name="NoteType"', ''), "<xsd:complexType> has no 'name'");
checkRefused('a field without a name', changeNotes(' name="Shade"', ''), "<xsd:element> has no 'name'");
checkRefused('a code without a value', changeNotes(' value="A4"', ''), "<xsd:enumeration> has no 'value'");
checkRefused('stray text', changeNotes('<xsd:sequence>', '<xsd:sequence>stray'), "holds the text 'stray'");
checkRefused('tags in a text', changeNotes('A short', '<xsd:any/>A short'), '<xsd:documentation> holds tags');
checkRefused('no namespace of its own', changeNotes(/targetNamespace="[^"]*"/, ''), 'has no targetNamespace');
checkRefused('text that is no XML', { textByPath: { 'common.xsd': '<a>' } }, 'common.xsd line 1');
checkRefused('a name that means nothing', changeNotes('"c:Shade"', '"c:Shadow"'), "no type is named 'c:Shadow'");
checkRefused('a name defined twice', changeNotes('"LetterType"', '"NoteType"'), '#NoteType is defined in notes/notes.xsd and in');
checkRefused(
	'a type where none can stand',
	changeNotes('<xsd:sequence>', '<xsd:sequence><xsd:simpleType><xsd:union/></xsd:simpleType>'),
	"anonymousSimpleType can't stand in globalComplexType",
);

pipeRunner(taskList.getList(), {}, () => finish());
