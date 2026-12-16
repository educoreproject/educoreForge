'use strict';

// Every tool is handed the same things. A tool that lacks one ends in a stack trace, perhaps late in a run.

const fs = require('fs');
const path = require('path');

const { checkEqual, finish } = require('../../../test/testKit');
const { openTools } = require('../lib/openTools');

const toolLibFolder = path.join(__dirname, '../../../toolLib');
const toolNameList = fs.readdirSync(toolLibFolder).filter((name) => fs.existsSync(path.join(toolLibFolder, name, `${name}.js`)));

// in the place of each tool, one that gives back what it was made with
toolNameList.forEach((toolName) => {
	const toolFilePath = path.join(toolLibFolder, toolName, `${toolName}.js`);
	require.cache[toolFilePath] = { id: toolFilePath, filename: toolFilePath, loaded: true, exports: (given) => given };
});

const settings = { plugins: { extraPluginFolderList: [] }, graph: {} };
openTools({ command: { spendLimit: 0, toolNameList }, settings, stores: {} }, (err, { toolByName }) => {
	checkEqual('no error', [err, toolNameList.length > 0], ['', true]);
	toolNameList.forEach((toolName) => {
		const given = toolByName[toolName];
		checkEqual(`what ${toolName} is handed`, Object.keys(given).filter((name) => given[name]).sort(), [
			'callPlugin',
			'graphAccess',
			'listPlugins',
			'settings',
			'spendGuard',
			'stores',
		]);
	});
	finish();
});
