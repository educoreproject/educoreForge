'use strict';

// Reads the whole Ed-Fi source with this reader and with the old program's, and compares all they found.
//
//     node standardLib/edfi/test/compareWithOldReader.js --oldForgePath=<old program>/forges/edfi
//
// Where this reader shapes a thing otherwise on purpose, the functions below turn the old shape into it.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const makeSourceReader = require('../lib/readEdfiSource');

const sourcePath = path.join(__dirname, '..', 'sourceFiles', '04');
const { values } = commandLineParser.getParameters();

const readText = ({ filePath }, callback) =>
	fs.readFile(filePath, 'utf8', (err, text) => callback(err ? err.message : '', { text }));

// --------------------------------------------------
// FROM THE OLD SHAPE TO THE NEW

const oldNameFieldList = [
	'entityName', 'associationName', 'choiceName', 'commonName', 'descriptorName', 'domainName', 'enumerationName',
	'inlineCommonName', 'interchangeName', 'sharedDecimalName', 'sharedIntegerName', 'sharedShortName',
	'sharedStringName', 'subdomainName',
];

const reshapeMember = ({ baseNamespace, localDomainItemName, localInterchangeItemName, ...others }) => ({
	...others,
	memberName: localDomainItemName || localInterchangeItemName,
	...(baseNamespace ? { memberNamespace: baseNamespace } : {}),
});

const reshapeConstruct = ({ construct, sourceInputName }) => {
	const {
		definingDomainEntityList = [], propertyList, enumerationItemList, mapTypeItemList, domainItemList,
		interchangeComponentList, ...others
	} = construct;
	const nameField = oldNameFieldList.find((fieldName) => others[fieldName]) || 'extendeeName';
	const constructName = others[nameField];
	if (nameField !== 'extendeeName') {
		delete others[nameField];
	}
	const definingList = definingDomainEntityList.map((entity) => ({ ...entity, propertyType: 'definingDomainEntity' }));
	const optionItemList = enumerationItemList || mapTypeItemList;
	const memberList = domainItemList || interchangeComponentList;
	return {
		...others,
		constructName,
		sourceInputName,
		...(propertyList ? { propertyList: [...definingList, ...propertyList] } : {}),
		...(optionItemList ? { optionItemList } : {}),
		...(memberList ? { memberList: memberList.map(reshapeMember) } : {}),
	};
};

// The two readers take the files in slightly different orders.
const inSourceOrder = (constructList) => {
	const placeOf = ({ sourceFileRelativePath, sourceLineNumber }) =>
		`${sourceFileRelativePath} ${String(sourceLineNumber).padStart(6, '0')}`;
	return [...constructList].sort((left, right) => (placeOf(left) < placeOf(right) ? -1 : 1));
};

const inCodeOrder = (codeValueListByDescriptorName) =>
	Object.fromEntries(
		Object.entries(codeValueListByDescriptorName).map(([descriptorName, codeValueList]) => [
			descriptorName,
			[...codeValueList].sort((left, right) => (left.codeValue < right.codeValue ? -1 : 1)),
		]),
	);

const taskList = new taskListPlus();

// --------------------------------------------------
// READ WITH BOTH

taskList.push((args, next) => {
	console.log(`reading ${sourcePath} with both readers`);
	makeSourceReader({ readText }).readEdfiSource({ sourcePath }, (err, result) => next(err, { ...args, ...result }));
});

taskList.push((args, next) => {
	const oldParser = require(path.resolve(args.oldForgePath, 'lib/metaEdParser'))();
	oldParser.parseMetaEdSnapshot({ snapshotPath: sourcePath }, (err, oldModel) => next(err, { ...args, oldModel }));
});

taskList.push((args, next) => {
	const oldLoader = require(path.resolve(args.oldForgePath, 'lib/descriptorCodeValueLoader'))();
	oldLoader.loadDescriptorCodeValues({ snapshotPath: sourcePath }, (err, oldValues) => next(err, { ...args, oldValues }));
});

// --------------------------------------------------
// COMPARE

taskList.push((args, next) => {
	const { parsed, oldModel, oldValues } = args;
	const oldConstructList = Object.entries(oldModel.constructsByInput).flatMap(([sourceInputName, constructList]) =>
		constructList.map((construct) => reshapeConstruct({ construct, sourceInputName })),
	);
	const oldValueList = oldValues.codeValueListByDescriptorName;
	const comparisonList = [
		['project version', parsed.projectVersion, oldModel.metadata.sourceInputs[0].projectVersion],
		['constructs', inSourceOrder(parsed.constructList), inSourceOrder(oldConstructList)],
		['code values', inCodeOrder(parsed.codeValueListByDescriptorName), inCodeOrder(oldValueList)],
	];

	const faultList = comparisonList.flatMap(([what, found, expected]) => {
		try {
			assert.deepStrictEqual(found, expected);
			return [];
		} catch (difference) {
			return [`${what} differ: ${difference.message}`];
		}
	});

	const propertyCount = parsed.constructList.flatMap(({ propertyList = [] }) => propertyList).length;
	const codeValueCount = Object.values(parsed.codeValueListByDescriptorName).flat().length;
	console.log(`${parsed.constructList.length} constructs, ${propertyCount} properties, ${codeValueCount} code values`);
	next(faultList.join('\n'), args);
});

pipeRunner(taskList.getList(), { oldForgePath: values.oldForgePath?.[0] }, (err) => {
	console.log(err ? `DIFFERENT\n${err}` : 'the same content');
	process.exitCode = err ? 1 : 0;
});
