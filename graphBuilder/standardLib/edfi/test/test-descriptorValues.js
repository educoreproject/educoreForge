'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { joinDescriptorValues } = require('../lib/descriptorValues/joinDescriptorValues');
const { parseDescriptorFile } = require('../lib/descriptorValues/parseDescriptorFile');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const taskList = new taskListPlus();

const parseRecords = (recordText, callback) =>
	parseDescriptorFile(
		{ text: `<InterchangeDescriptors xmlns="x">${recordText}</InterchangeDescriptors>`, sourceFileName: 'typed.xml' },
		callback,
	);

// --------------------------------------------------
// READING

taskList.push((args, next) => {
	const recordText = `
		<ColourDescriptor><CodeValue>Red </CodeValue><Description>Like blood &amp; wine</Description></ColourDescriptor>
		<ColourDescriptor><CodeValue>Blue</CodeValue><ShortDescription>B</ShortDescription><Namespace>uri://x</Namespace></ColourDescriptor>`;
	parseRecords(recordText, (err, result) => {
		checkEqual('no error', err, '');
		checkEqual('two values, the space kept', result, {
			descriptorName: 'Colour',
			codeValueList: [
				{ codeValue: 'Red ', description: 'Like blood & wine' },
				{ codeValue: 'Blue', shortDescription: 'B', namespace: 'uri://x' },
			],
		});
		next('', args);
	});
});

const faultCaseList = [
	['an unknown field', '<ColourDescriptor><CodeValue>a</CodeValue><Shade>b</Shade></ColourDescriptor>', 'a record has Shade'],
	['a field twice', '<ColourDescriptor><CodeValue>a</CodeValue><CodeValue>b</CodeValue></ColourDescriptor>', 'a record has CodeValue'],
	['an attribute', '<ColourDescriptor shade="b"><CodeValue>a</CodeValue></ColourDescriptor>', 'a record has $'],
	['an attribute of a field', '<ColourDescriptor><CodeValue x="y">a</CodeValue></ColourDescriptor>', 'a record has CodeValue'],
	['loose text', '<ColourDescriptor>loose<CodeValue>a</CodeValue></ColourDescriptor>', 'a record has _'],
	['no code', '<ColourDescriptor><Description>a</Description></ColourDescriptor>', 'a record has no CodeValue'],
	['a blank code', '<ColourDescriptor><CodeValue> </CodeValue></ColourDescriptor>', 'a record has no CodeValue'],
	['an empty record', '<ColourDescriptor/>', 'a record has no CodeValue'],
	['two descriptors', '<ADescriptor/><BDescriptor/>', 'records of one descriptor'],
	['no records', '', 'records of one descriptor'],
	['broken XML', '<ADescriptor>', 'typed.xml: '],
];
faultCaseList.forEach(([what, recordText, expectedFault]) => {
	taskList.push((args, next) => {
		parseRecords(recordText, (err) => {
			checkIncludes(what, err, expectedFault);
			next('', args);
		});
	});
});

// --------------------------------------------------
// JOINING

const makeFile = (sourceInputName, codeValueList) => ({
	sourceInputName,
	sourceFileRelativePath: `${sourceInputName}/Colour.xml`,
	parsedFile: { descriptorName: 'Colour', codeValueList },
});
const red = { codeValue: 'Red', description: 'Warm' };
const coreFile = makeFile('core', [red]);

checkEqual(
	'a repeated value is kept once, from the first file',
	joinDescriptorValues({ parsedFileList: [coreFile, makeFile('more', [red, { codeValue: 'Blue' }])] }),
	{
		fault: '',
		codeValueListByDescriptorName: {
			Colour: [
				{ ...red, sourceInputName: 'core', sourceFileRelativePath: 'core/Colour.xml' },
				{ codeValue: 'Blue', sourceInputName: 'more', sourceFileRelativePath: 'more/Colour.xml' },
			],
		},
	},
);
checkIncludes(
	'a value that differs is a fault',
	joinDescriptorValues({ parsedFileList: [coreFile, makeFile('more', [{ ...red, description: 'Hot' }])] }).fault,
	'Colour has the value Red twice, and differently, in core/Colour.xml and more/Colour.xml',
);

pipeRunner(taskList.getList(), {}, finish);
