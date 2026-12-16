'use strict';

// Hands plugins the code they share. Nothing is listed here: what is in the folders is handed out.
//
//     <folder>/<name>.js              is pluginLib.<name>
//     families/<family>/<family>.js   is pluginLib.families.<family>
//
// A helper file's module.exports is the thing itself. A family's is ({ pluginLib }) => what it hands
// out, so that families can use the helpers. Folders inside a helper folder, such as lib and test,
// are its own business.

const fs = require('fs');
const path = require('path');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const familiesFolderName = 'families';
const notHelperFolderNameList = [familiesFolderName, 'test'];

const namesOfFolders = (folder) =>
	fs
		.readdirSync(folder, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map(({ name }) => name);

// --------------------------------------------------
// WHAT THERE IS: [{ name, filePath }]

const findHelpers = ({ pluginLibFolder }) =>
	namesOfFolders(pluginLibFolder)
		.filter((folderName) => !notHelperFolderNameList.includes(folderName))
		.flatMap((folderName) =>
			fs
				.readdirSync(path.join(pluginLibFolder, folderName))
				.filter((fileName) => fileName.endsWith('.js'))
				.map((fileName) => ({
					name: path.basename(fileName, '.js'),
					filePath: path.join(pluginLibFolder, folderName, fileName),
				})),
		);

const findFamilies = ({ pluginLibFolder }) => {
	const familiesFolder = path.join(pluginLibFolder, familiesFolderName);
	return fs.existsSync(familiesFolder)
		? namesOfFolders(familiesFolder).map((name) => ({
				name,
				filePath: path.join(familiesFolder, name, `${name}.js`),
			}))
		: [];
};

// --------------------------------------------------
// loadPluginLib({ pluginLibFolder }) -> { err, pluginLib }

const loadPluginLib = ({ pluginLibFolder }) => {
	const helperList = findHelpers({ pluginLibFolder });
	const familyList = findFamilies({ pluginLibFolder });

	const repeated = helperList.find(
		(helper, index) => helperList.findIndex(({ name }) => name === helper.name) !== index,
	);
	if (repeated) {
		return { err: `${moduleName}: two helpers are called ${repeated.name}. One is ${repeated.filePath}` };
	}

	const unfinished = familyList.find(({ filePath }) => !fs.existsSync(filePath));
	if (unfinished) {
		return { err: `${moduleName}: the family ${unfinished.name} has no file ${unfinished.filePath}` };
	}

	const pluginLib = { families: {} };
	helperList.forEach(({ name, filePath }) => {
		pluginLib[name] = require(filePath);
	});
	familyList.forEach(({ name, filePath }) => {
		pluginLib.families[name] = require(filePath)({ pluginLib });
	});
	return { err: '', pluginLib };
};

module.exports = { loadPluginLib };
