'use strict';

const readSource = require('../readSource');
const { checkEqual, finish } = require('../../../../test/testKit');

const sourceProfile = {
	shapeFileName: 'shapes.csv',
	profileFileNameList: ['one.csv', 'two.csv'],
	namespaceFileName: 'namespaces.csv',
	metadataFileName: 'about.csv',
	shapeColumnList: [{ columnName: 'shape' }],
	profileColumnList: [{ columnName: 'property' }, { columnName: 'severity', isOptionalColumn: true }],
	namespaceColumnList: [{ columnName: 'prefix' }, { columnName: 'URI' }],
};

// the first line is the header row
const makeFile = ([headerList, ...cellListList]) => ({
	headerList,
	rowList: cellListList.map((cellList, index) => ({
		lineNumber: index + 2,
		cellList,
		cellByHeader: Object.fromEntries(headerList.map((header, position) => [header, cellList[position]])),
	})),
});
const rightFiles = {
	'shapes.csv': [['shape'], ['Person']],
	'one.csv': [['property'], ['name']],
	'two.csv': [['property', 'severity'], ['age', 'low']],
	'namespaces.csv': [['prefix', 'URI'], ['x', 'urn:x#']],
	'about.csv': [['title', 'A profile'], ['date', '2026']],
};

const read = (changedFiles, callback) => {
	const lineListByFileName = { ...rightFiles, ...changedFiles };
	const readCsv = ({ filePath }, readCallback) => readCallback('', makeFile(lineListByFileName[filePath.replace('folder/', '')]));
	readSource({ pluginLib: { readCsv }, sourceProfile })({ sourcePath: 'folder' }, callback);
};

read({}, (err, result) =>
	checkEqual('the five files', [err, result], [
		'',
		{
			parsed: {
				shapeRowList: [{ sourceFileName: 'shapes.csv', lineNumber: 2, cellByHeader: { shape: 'Person' } }],
				profileRowList: [
					{ sourceFileName: 'one.csv', lineNumber: 2, cellByHeader: { property: 'name' } },
					{ sourceFileName: 'two.csv', lineNumber: 2, cellByHeader: { property: 'age', severity: 'low' } },
				],
				namespaceIriByPrefix: { x: 'urn:x#' },
				metadataByName: { title: 'A profile', date: '2026' },
			},
		},
	]),
);

const faultTable = [
	['an unknown column', { 'one.csv': [['property', 'colour']] }, 'one.csv: unknown column colour'],
	['a column is gone', { 'two.csv': [['severity']] }, 'two.csv: no column property'],
	['a prefix twice', { 'namespaces.csv': [['prefix', 'URI'], ['x', 'a'], ['x', 'b']] }, 'namespaces.csv: x is there twice'],
	['the header line of about.csv counts too', { 'about.csv': [['title', 'a'], ['title', 'b']] }, 'about.csv: title is there twice'],
];
faultTable.forEach(([what, changedFiles, fault]) => read(changedFiles, (err) => checkEqual(what, err, `readSource: ${fault}`)));

finish();
