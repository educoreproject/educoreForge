'use strict';

// A source of four small files, written to a temporary folder.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const makeSourceReader = require('../lib/readEdfiSource');
const readJson = require('../../../pluginLib/readers/readJson');
const readText = require('../../../pluginLib/readers/readText');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const { readEdfiSource } = makeSourceReader({ readText, readJson });

const sourcePath = fs.mkdtempSync(path.join(os.tmpdir(), 'edfiSource-'));
const writeSourceFile = (sourceFileName, text) => {
	const filePath = path.join(sourcePath, sourceFileName);
	fs.mkdirSync(path.dirname(filePath), { recursive: true });
	fs.writeFileSync(filePath, text);
};

const packageText = '{ "version": "3.0.1", "metaEdProject": { "projectVersion": "5.2.0" } }';
const writeSource = () => {
	writeSourceFile('metaEdModel/package.json', packageText);
	writeSourceFile('metaEdModel/Shared/Name.metaed', 'Shared String Name documentation "x" max length 9');
	writeSourceFile('tpdmCommunityModel/Colour.metaed', 'Descriptor Colour documentation "y"');
	writeSourceFile('tpdmCommunityModel/LICENSE', 'not MetaEd');
	writeSourceFile('descriptorCodeValues/Colour.xml', '<InterchangeDescriptors><ColourDescriptor><CodeValue>Red</CodeValue></ColourDescriptor></InterchangeDescriptors>');
	writeSourceFile('tpdmDescriptorCodeValues/Colour.xml', '<InterchangeDescriptors><ColourDescriptor><CodeValue>Blue</CodeValue></ColourDescriptor></InterchangeDescriptors>');
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	writeSource();
	readEdfiSource({ sourcePath }, (err, result) => {
		checkEqual('no error', err, '');
		checkEqual('everything, with where it was found', result, {
			parsed: {
				projectVersion: '5.2.0',
				constructList: [
					{
						constructType: 'sharedString',
						constructName: 'Name',
						sourceLineNumber: 1,
						documentationText: 'x',
						maxLength: 9,
						sourceInputName: 'metaEdModel',
						sourceFileRelativePath: 'metaEdModel/Shared/Name.metaed',
					},
					{
						constructType: 'descriptor',
						constructName: 'Colour',
						sourceLineNumber: 1,
						documentationText: 'y',
						propertyList: [],
						sourceInputName: 'tpdmCommunityModel',
						sourceFileRelativePath: 'tpdmCommunityModel/Colour.metaed',
					},
				],
				codeValueListByDescriptorName: {
					Colour: [
						{
							codeValue: 'Red',
							sourceInputName: 'descriptorCodeValues',
							sourceFileRelativePath: 'descriptorCodeValues/Colour.xml',
						},
						{
							codeValue: 'Blue',
							sourceInputName: 'tpdmDescriptorCodeValues',
							sourceFileRelativePath: 'tpdmDescriptorCodeValues/Colour.xml',
						},
					],
				},
			},
		});
		next('', args);
	});
});

// --------------------------------------------------
// DAMAGED SOURCES: each damage is made on a whole source, and stops the reading

const damageList = [
	['a broken model file', () => writeSourceFile('metaEdModel/Shared/Name.metaed', 'Shared String'), 'metaEdModel/Shared/Name.metaed: expected ID'],
	['a version that is missing', () => writeSourceFile('metaEdModel/package.json', '{ "version": "3.0.1" }'), 'no metaEdProject.projectVersion'],
	['a package.json that is no JSON', () => writeSourceFile('metaEdModel/package.json', '{'), 'JSON'],
	[
		'a folder whose files are named otherwise',
		() => fs.renameSync(path.join(sourcePath, 'metaEdModel/Shared/Name.metaed'), path.join(sourcePath, 'metaEdModel/Shared/Name.txt')),
		'no .metaed file in',
	],
	['a missing folder', () => fs.rmSync(path.join(sourcePath, 'tpdmDescriptorCodeValues'), { recursive: true }), 'ENOENT'],
];
damageList.forEach(([what, damage, expectedFault]) => {
	taskList.push((args, next) => {
		writeSource();
		damage();
		readEdfiSource({ sourcePath }, (err) => {
			checkIncludes(what, err, expectedFault);
			next('', args);
		});
	});
});

pipeRunner(taskList.getList(), {}, () => {
	fs.rmSync(sourcePath, { recursive: true });
	finish();
});
