'use strict';

// Every real plugin loads, and no framework code or test knows one by name.

const fs = require('fs');
const path = require('path');

const { openPluginCaller } = require('../pluginCaller');
const { kindList } = require('../pluginKinds.json');
const { loadPluginLib } = require('../../../pluginLib/pluginLib');
const loadPluginGen = require('../lib/loadPlugin');
const { checkEqual, finish } = require('../../../test/testKit');

const programFolder = path.join(__dirname, '../../..');

// --------------------------------------------------
// LOADING

const { pluginLib } = loadPluginLib({ pluginLibFolder: path.join(programFolder, 'pluginLib') });
const { loadPlugin } = loadPluginGen({ pluginLib });

openPluginCaller({ extraPluginFolderList: [] }, (openErr, { listPlugins }) => {
	kindList.forEach(({ pluginKind, folderName, fileName }) => {
		const { methodList } = require(`../methodSpecifications/${pluginKind}.json`);
		listPlugins({ pluginKind }).forEach((pluginName) => {
			const filePath = path.join(programFolder, folderName, pluginName, fileName);
			const { err } = loadPlugin({ filePath, methodNameList: methodList.map(({ methodName }) => methodName) });
			checkEqual(`${pluginName} ${pluginKind}`, err, '');
		});
	});
});

// --------------------------------------------------
// NAMES
// A plugin's name counts when it is a whole quoted text or a part of a path in one. As a plain word
// it may be something else: one standard is called what JavaScript calls a branch of a switch.

const listJsFiles = (folder) =>
	fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		const entryPath = path.join(folder, entry.name);
		if (entry.isDirectory()) {
			return listJsFiles(entryPath);
		}
		return entry.name.endsWith('.js') ? [entryPath] : [];
	});

const nameList = ['standardLib', 'judgeLib'].flatMap((folderName) =>
	fs
		.readdirSync(path.join(programFolder, folderName), { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map(({ name }) => name),
);

const namesQuotedIn = (text) =>
	nameList.filter((name) => new RegExp(`(['"\`/])${name}(?=['"\`/])`).test(text));

checkEqual('the search finds a quoted name', namesQuotedIn(`callPlugin('${nameList[0]}')`), [nameList[0]]);
checkEqual('and a name in a path', namesQuotedIn(`require('../x/${nameList[0]}/forge')`), [nameList[0]]);

['frameworkLib', 'toolLib', 'devTools/benchTests']
	.map((folderName) => path.join(programFolder, folderName))
	.filter((folder) => fs.existsSync(folder))
	.flatMap(listJsFiles)
	.forEach((filePath) => {
		checkEqual(path.relative(programFolder, filePath), namesQuotedIn(fs.readFileSync(filePath, 'utf8')), []);
	});

finish();
