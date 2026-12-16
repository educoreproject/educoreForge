'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const { readSettings } = require('../lib/readSettings');
const { settingList } = require('../settingsTable.json');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const sampleFilePath = path.join(__dirname, '../../../test/samples/settings/graphBuilderSettings.ini');
const sampleText = fs.readFileSync(sampleFilePath, 'utf8');
const instancesFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'test-readSettings-'));

const readFrom = (filePath, check) =>
	readSettings({ environment: { GRAPHBUILDER_SETTINGS: filePath }, instancesFolder }, check);

// --------------------------------------------------
// ALL THERE

readFrom(sampleFilePath, (err, settings) => {
	checkEqual('no error', err, '');
	checkEqual('a section', settings.graph, {
		neo4jImage: 'neo4j:5.26',
		portSearchStart: 7811,
		portSearchSpan: 200,
		readyTimeoutSeconds: 300,
		structuralVersion: 'V.09',
	});
	checkEqual('an empty list', settings.plugins, { extraPluginFolderList: [] });
});

// the one a person copies
readFrom(path.join(__dirname, '../../../graphBuilderSettings.sample.ini'), (err) => checkEqual('the sample to copy', err, ''));

// --------------------------------------------------
// EACH ONE TAKEN OUT

settingList.forEach(({ settingName, sectionName }) => {
	const damagedFilePath = path.join(instancesFolder, 'damaged.ini');
	fs.writeFileSync(damagedFilePath, sampleText.replace(new RegExp(`^${settingName}=.*\n`, 'm'), ''));
	readFrom(damagedFilePath, (err) => checkIncludes(settingName, err, `${settingName} in [${sectionName}] is missing`));
});

const wrongFilePath = path.join(instancesFolder, 'wrong.ini');
fs.writeFileSync(wrongFilePath, sampleText.replace('dimensions=1024', 'dimensions=many'));
readFrom(wrongFilePath, (err) => checkIncludes('a word for a number', err, "dimensions in [embedder] is 'many', and must be a number"));

// --------------------------------------------------
// WHICH FILE

const readByInstance = (check) => readSettings({ environment: {}, instancesFolder }, check);
const addInstance = (instanceName) => {
	fs.mkdirSync(path.join(instancesFolder, instanceName));
	fs.copyFileSync(sampleFilePath, path.join(instancesFolder, instanceName, 'graphBuilderSettings.ini'));
};

readSettings({ environment: {}, instancesFolder: '/nowhere/at/all' }, (err) =>
	checkIncludes('no folder of instances', err, 'Or name one with GRAPHBUILDER_SETTINGS'),
);
readFrom('/nowhere/at/all.ini', (err) => checkIncludes('a file that is not there', err, 'there is no such file'));
readByInstance((err) => checkIncludes('no instance has one', err, 'there are 0'));
addInstance('first');
readByInstance((err) => checkEqual('the one instance that has it', err, ''));
addInstance('second');
readByInstance((err) => checkIncludes('two instances have one', err, 'there are 2'));

finish();
