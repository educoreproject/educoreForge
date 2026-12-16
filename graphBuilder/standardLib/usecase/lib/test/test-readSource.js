'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readSource = require('../readSource');
const { checkEqual, finish } = require('../../../../test/testKit');

const rightFiles = {
	'cases/a.json': { name: 'a' },
	'cases/b.json': { name: 'b' },
	'formats/one.json': { $id: 'https://x.org/use-case/v0.11/case.json' },
	'resolutionRegistry.json': { X: {} },
};

const read = (documentByFileName, callback) => {
	const checksumText = Object.keys(documentByFileName).map((fileName) => `abc  ${fileName}\n`).join('');
	const pluginLib = {
		readText: (request, readCallback) => readCallback('', { text: checksumText }),
		readJson: ({ filePath }, readCallback) => readCallback('', { document: documentByFileName[filePath.replace('folder/', '')] }),
	};
	readSource({ pluginLib })({ sourcePath: 'folder' }, callback);
};

const { 'resolutionRegistry.json': registry, ...withoutRegistry } = rightFiles;
const expectedStart = 'readSource: expected cases, one format and resolutionRegistry.json, found ';
const faultTable = [
	['no registry', withoutRegistry, `${expectedStart}cases/a.json, cases/b.json, formats/one.json`],
	['a second format', { ...rightFiles, 'formats/two.json': {} }, `${expectedStart}${Object.keys(rightFiles).join(', ')}, formats/two.json`],
	['a file nobody knows', { ...rightFiles, 'notes.json': {} }, `${expectedStart}${Object.keys(rightFiles).join(', ')}, notes.json`],
	['a format without a version', { ...rightFiles, 'formats/one.json': {} }, 'readSource: no version in the $id of formats/one.json'],
];

const taskList = new taskListPlus();

taskList.push((args, next) => {
	read(rightFiles, (err, result) => {
		checkEqual('the whole release', [err, result], [
			'',
			{
				parsed: {
					sourceFileNameList: Object.keys(rightFiles),
					useCaseList: [
						{ sourceFileName: 'cases/a.json', document: { name: 'a' } },
						{ sourceFileName: 'cases/b.json', document: { name: 'b' } },
					],
					formatVersion: '0.11',
					resolutionRegistry: { X: {} },
				},
			},
		]);
		next('', args);
	});
});

faultTable.forEach(([what, documentByFileName, fault]) =>
	taskList.push((args, next) => {
		read(documentByFileName, (err) => {
			checkEqual(what, err, fault);
			next('', args);
		});
	}),
);

pipeRunner(taskList.getList(), {}, (err) => {
	checkEqual('the list ran to its end', err, '');
	finish();
});
