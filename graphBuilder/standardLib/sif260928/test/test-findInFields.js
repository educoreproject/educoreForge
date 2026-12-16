'use strict';

// What is found in the fields before any node is made.

const { describePlace } = require('../lib/graph/describePlace');
const { findCodesets } = require('../lib/graph/findCodesets');
const { findElements } = require('../lib/graph/findElements');
const { findQuestions } = require('../lib/graph/findQuestions');
const { findReferences } = require('../lib/graph/findReferences');
const { makeReadablePath } = require('../lib/graph/makeReadablePath');
const { checkEqual, finish } = require('../../../test/testKit');

const makeField = (xpath, others) => ({
	xpath,
	name: xpath.split('/').at(-1),
	tableTitle: xpath.split('/')[1],
	...describePlace({ xpath }),
	...others,
});
const xpathsOf = (fieldList) => fieldList.map(({ xpath }) => xpath);

// --------------------------------------------------
// PLACES

checkEqual('an attribute deep in an object', describePlace({ xpath: '/Boxes/Box/SIF_Metadata/Time/@Type' }), {
	objectPath: '/Boxes/Box',
	objectName: 'Box',
	relativePath: 'SIF_Metadata/Time/@Type',
	parentPath: '/Boxes/Box/SIF_Metadata',
	xpathDepth: 5,
	isAttribute: true,
	sharedBlock: 'SIF_Metadata',
});
checkEqual("an object's own attribute stays in the object", describePlace({ xpath: '/Boxes/Box/@RefId' }).parentPath, '/Boxes/Box');
checkEqual('an element', describePlace({ xpath: '/Boxes/Box/Lid/Colour' }).parentPath, '/Boxes/Box/Lid');
checkEqual('what is in no shared block', describePlace({ xpath: '/Boxes/Box/Lid' }).sharedBlock, 'model');

[
	['Demographics/BirthDate', 'Demographics / Birth Date'],
	['W4Date', 'W4 Date'],
	['LEAInfo', 'LEA Info'],
	['TitleIProgram', 'Title I Program'],
	['OtherLEAs', 'Other LEAs'],
	['LEAsServed', 'LEAs Served'],
	['SIF_Metadata/@Type', 'SIF Metadata / Type'],
].forEach(([relativePath, expected]) => checkEqual(relativePath, makeReadablePath(relativePath), expected));

// --------------------------------------------------
// ELEMENTS

const { objectList, containerList } = findElements({
	fieldList: [
		makeField('/Boxes/Box/Lid/Hinge/Colour'),
		makeField('/Boxes/Box/Weight'),
		makeField('/Boxes/Box/Weight/@Unit'),
	],
});
checkEqual('the object', objectList, [{ objectPath: '/Boxes/Box', objectName: 'Box', fieldCount: 3, tableTitle: 'Boxes' }]);
checkEqual('containers, the outer first, and no field among them', containerList, [
	{ containerPath: '/Boxes/Box/Lid', name: 'Lid', objectName: 'Box' },
	{ containerPath: '/Boxes/Box/Lid/Hinge', name: 'Hinge', objectName: 'Box' },
]);

// --------------------------------------------------
// QUESTIONS

const askedTwice = findQuestions({
	fieldList: [
		makeField('/Pets/Pet/Name', { description: 'A name.', cedsElementId: 'P000001' }),
		makeField('/Boxes/Box/Name', { description: 'A name.', cedsElementId: 'P000001' }),
		makeField('/Cups/Cup/Name', { description: 'Another thing.' }),
	],
});
checkEqual(
	'the same question in two objects',
	askedTwice.map(({ fieldList }) => xpathsOf(fieldList)),
	[['/Pets/Pet/Name', '/Boxes/Box/Name'], ['/Cups/Cup/Name']],
);
const { questionRefId, ...carried } = askedTwice[0].carriedProperties;
checkEqual('what it carries', carried, {
	relativePath: 'Name',
	contextText: 'Name',
	instanceCount: 2,
	sharedBlock: 'model',
	objectNameList: ['Box', 'Pet'],
	objectNameSampleList: ['Box', 'Pet'],
	cedsElementId: 'P000001',
});

const split = findQuestions({
	fieldList: [
		makeField('/Pets/Pet/Name', { cedsElementId: 'P000001' }),
		makeField('/Boxes/Box/Name', { cedsElementId: 'P000002' }),
		makeField('/Cups/Cup/Name'),
		makeField('/Jars/Jar/Name', { cedsElementId: 'P000001' }),
	],
});
checkEqual(
	'two CEDS IDs split a question, and no ID is a part of its own',
	split.map(({ fieldList }) => xpathsOf(fieldList)),
	[['/Pets/Pet/Name', '/Jars/Jar/Name'], ['/Boxes/Box/Name'], ['/Cups/Cup/Name']],
);
checkEqual('the parts have different IDs', new Set(split.map(({ carriedProperties }) => carriedProperties.questionRefId)).size, 3);

const partlyNamed = findQuestions({
	fieldList: [makeField('/Pets/Pet/Name', { cedsElementId: 'P000001' }), makeField('/Boxes/Box/Name')],
});
checkEqual(
	'an ID that only some fields have splits nothing, and is not the question\'s',
	partlyNamed.map(({ fieldList, carriedProperties }) => [fieldList.length, carriedProperties.cedsElementId]),
	[[2, undefined]],
);

// --------------------------------------------------
// CODESETS

const colours = { format: '"Red, Blue"', codeValueList: ['Red', 'Blue'] };
const codesetList = findCodesets({
	fieldList: [
		makeField('/Boxes/Box/Lid/Code', colours),
		makeField('/Cups/Cup/Lid/Code', colours),
		makeField('/Cups/Cup/Colour', colours),
		makeField('/Jars/Jar/Colour', colours),
		makeField('/Jars/Jar/Glass/Colour', colours),
		makeField('/Jars/Jar/Size', { format: 'NN' }),
	],
});
checkEqual(
	'one list, named after its first three fields',
	codesetList.map(({ name, fieldList }) => [name, fieldList.length]),
	[['Lid/Code, Cup/Colour, Jar/Colour and 1 more', 5]],
);

// --------------------------------------------------
// REFERENCES

const referringList = [
	makeField('/Boxes/Box/@RefId'),
	makeField('/Pets/Pet/BoxRefId'),
	makeField('/Pets/Pet/@OwnerRefId'),
	makeField('/Pets/Pet/ThingRefId'),
	makeField('/Pets/Pet/BoxesRefId'),
];
checkEqual(
	'by its name, by the map, or not at all',
	findReferences({
		fieldList: referringList,
		tableTitleByRefIdName: { OwnerRefId: 'Boxes', ThingRefId: 'UNRESOLVABLE_GENERIC_REF' },
	}),
	{
		referenceList: [
			{ xpath: '/Pets/Pet/BoxRefId', objectPath: '/Boxes/Box', resolvedThrough: 'objectName' },
			{ xpath: '/Pets/Pet/@OwnerRefId', objectPath: '/Boxes/Box', resolvedThrough: 'refIdResolutionMap' },
		],
		unresolvedXpathList: ['/Pets/Pet/ThingRefId', '/Pets/Pet/BoxesRefId'],
		faultList: [],
	},
);
checkEqual(
	'a table that is not there',
	findReferences({ fieldList: referringList, tableTitleByRefIdName: { OwnerRefId: 'Crates' } }).faultList,
	["the RefId map has OwnerRefId refer to the table Crates, which isn't in the source"],
);

finish();
