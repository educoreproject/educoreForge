'use strict';

// Reads graphBuilderSettings.ini. The environment variable GRAPHBUILDER_SETTINGS names the file.
// Without it, the file is in the one configs/instanceSpecific folder that has it.
// Every setting must be there: nothing is filled in. One that is empty on purpose is written '',
// because the reader of the file drops a name with nothing after it.

const fs = require('fs');
const path = require('path');

const configFileProcessor = require('qtools-config-file-processor');

const { tryToRun } = require('../../pluginCaller/lib/callMethod');
const { settingList } = require('../settingsTable.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const settingsFileName = 'graphBuilderSettings.ini';
const environmentName = 'GRAPHBUILDER_SETTINGS';

// --------------------------------------------------
// WHICH FILE

const findSettingsFile = ({ environment, instancesFolder }) => {
	const namedFilePath = environment[environmentName];
	if (namedFilePath) {
		return fs.existsSync(namedFilePath)
			? { err: '', settingsFilePath: namedFilePath }
			: { err: `${environmentName} names ${namedFilePath}, and there is no such file` };
	}
	const foundList = fs
		.readdirSync(instancesFolder)
		.map((instanceName) => path.join(instancesFolder, instanceName, settingsFileName))
		.filter((filePath) => fs.existsSync(filePath));
	return foundList.length === 1
		? { err: '', settingsFilePath: foundList[0] }
		: { err: `one ${settingsFileName} is needed in the folders of ${instancesFolder}, and there are ${foundList.length}. Or name one with ${environmentName}` };
};

// --------------------------------------------------
// WHAT IS IN IT
// Each reader gives undefined for what isn't a value of its type.

const settingReaders = {
	text: (given) => (String(given).trim() === '' ? undefined : String(given)),
	number: (given) => (String(given).trim() !== '' && Number.isFinite(Number(given)) ? Number(given) : undefined),
	textList: (given) =>
		String(given)
			.split(',')
			.map((text) => text.trim())
			.filter(Boolean),
};

const readSetting = ({ contents, sectionName, settingName, settingType }) => {
	const given = (contents[sectionName] || {})[settingName];
	return given === undefined ? undefined : settingReaders[settingType](given);
};

// readSettings({ environment, instancesFolder }, callback) -> settings, by section and name
const readSettings = ({ environment, instancesFolder }, callback) => {
	const { err, settingsFilePath } = findSettingsFile({ environment, instancesFolder });
	if (err) {
		callback(`${moduleName}: ${err}`);
		return;
	}
	const { thrownText, result: contents } = tryToRun(() => configFileProcessor.getConfig(settingsFilePath));
	if (thrownText) {
		callback(`${moduleName}: reading ${settingsFilePath}: ${thrownText}`);
		return;
	}

	const readList = settingList.map((setting) => ({ ...setting, value: readSetting({ contents, ...setting }) }));
	const missingList = readList.filter(({ value }) => value === undefined);
	if (missingList.length > 0) {
		const missingText = missingList
			.map(({ sectionName, settingName, settingType }) => `${settingName} in [${sectionName}] (${settingType})`)
			.join(', ');
		callback(`${moduleName}: ${settingsFilePath} lacks ${missingText}`);
		return;
	}

	const settings = {};
	readList.forEach(({ sectionName, settingName, value }) => {
		settings[sectionName] = { ...settings[sectionName], [settingName]: value };
	});
	callback('', settings);
};

module.exports = { readSettings };
