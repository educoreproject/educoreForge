'use strict';

// Makes what the tools share, and the tools this command uses.

const path = require('path');

const { openPluginCaller } = require('../../pluginCaller/pluginCaller');
const makeGraphAccess = require('../../graphAccess/graphAccess');
const makeSpendGuard = require('../../spendGuard/spendGuard');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const toolLibFolder = path.join(__dirname, '..', '..', '..', 'toolLib');

// openTools({ command, settings, stores }, callback)
//     -> { toolByName, callPlugin, listPlugins, spendGuard }
const openTools = ({ command, settings, stores }, callback) => {
	const { extraPluginFolderList } = settings.plugins;
	openPluginCaller({ extraPluginFolderList }, (err, pluginCaller) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const { callPlugin, listPlugins } = pluginCaller;
		const spendGuard = makeSpendGuard({ spendLimit: command.spendLimit });
		const graphAccess = makeGraphAccess({ settings });

		const toolByName = {};
		command.toolNameList.forEach((toolName) => {
			const makeTool = require(path.join(toolLibFolder, toolName, `${toolName}.js`));
			toolByName[toolName] = makeTool({ stores, callPlugin, listPlugins, graphAccess, spendGuard, settings });
		});
		callback('', { toolByName, callPlugin, listPlugins, spendGuard });
	});
};

module.exports = { openTools };
