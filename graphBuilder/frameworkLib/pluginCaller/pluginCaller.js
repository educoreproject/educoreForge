'use strict';

// The only way into a plugin. It finds the plugin by its folder's name, calls the method, checks
// what comes back, and says who was at fault. See callMethod.js for what it catches.
//
//     openPluginCaller({ extraPluginFolderList }, callback)   gives { callPlugin, listPlugins }
//     callPlugin({ pluginKind, pluginName, methodName, request }, callback)
//     listPlugins({ pluginKind })   gives the names that exist, sorted

const fs = require('fs');
const path = require('path');

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const findPluginsGen = require('./lib/findPlugins');
const loadPluginGen = require('./lib/loadPlugin');
const checkResultGen = require('./lib/checkResult');
const { callMethod } = require('./lib/callMethod');
const { loadPluginLib } = require('../../pluginLib/pluginLib');
const { kindList } = require('./pluginKinds.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const programFolder = path.join(__dirname, '..', '..');

const makePluginCaller = ({ pluginFolderList, pluginLib }) => {
	const { findPlugins } = findPluginsGen({ pluginFolderList });
	const { loadPlugin } = loadPluginGen({ pluginLib });
	const { checkResult, checkErrorResult } = checkResultGen({ vocabulary: pluginLib.vocabulary });

	const kindByName = new Map(
		kindList.map((kind) => [
			kind.pluginKind,
			{ ...kind, ...require(path.join(__dirname, 'methodSpecifications', `${kind.pluginKind}.json`)) },
		]),
	);

	// --------------------------------------------------
	// listPlugins({ pluginKind }) -> names, sorted

	const listPlugins = ({ pluginKind }) => [
		...new Set(findPlugins(kindByName.get(pluginKind)).map(({ pluginName }) => pluginName)),
	];

	// --------------------------------------------------
	// A PLUGIN IS LOADED ONCE IN A RUN

	const loadedByAddress = new Map();

	const openPlugin = ({ pluginKind, pluginName }) => {
		const address = `${pluginKind} ${pluginName}`;
		if (!loadedByAddress.has(address)) {
			loadedByAddress.set(address, findAndLoad({ pluginKind, pluginName }));
		}
		return loadedByAddress.get(address);
	};

	const findAndLoad = ({ pluginKind, pluginName }) => {
		const kind = kindByName.get(pluginKind);
		const foundList = findPlugins(kind).filter((found) => found.pluginName === pluginName);
		if (foundList.length === 0) {
			return { err: `there is none with this name. There are: ${listPlugins({ pluginKind }).join(', ')}` };
		}
		if (foundList.length > 1) {
			return { err: `two have this name: ${foundList.map(({ filePath }) => filePath).join(' and ')}` };
		}
		return loadPlugin({
			filePath: foundList[0].filePath,
			methodNameList: kind.methodList.map(({ methodName }) => methodName),
		});
	};

	// --------------------------------------------------
	// callPlugin({ pluginKind, pluginName, methodName, request }, callback)

	const callPlugin = ({ pluginKind, pluginName, methodName, request = {} }, callback) => {
		const where = `${pluginName} ${pluginKind}.${methodName}`;
		const methodSpecification = kindByName
			.get(pluginKind)
			.methodList.find((method) => method.methodName === methodName);

		const taskList = new taskListPlus();

		// --------------------------------------------------
		// OPEN THE PLUGIN

		taskList.push((args, next) => {
			const { err, plugin } = openPlugin({ pluginKind, pluginName });
			next(err && `${pluginName} ${pluginKind}: ${err}`, { plugin });
		});

		// --------------------------------------------------
		// CALL THE METHOD
		// After an error, the result goes along too: it may say what was paid.

		taskList.push((args, next) => {
			const localCallback = (err, result) => {
				if (err) {
					const problemText = checkErrorResult({ methodSpecification, result });
					next(problemText ? `${err}. With the error it also gave a wrong result: ${problemText}` : err, {
						result,
					});
					return;
				}
				next('', { ...args, result });
			};
			callMethod({ method: args.plugin[methodName], request, where }, localCallback);
		});

		// --------------------------------------------------
		// ASK THE PLUGIN WHAT THE RESULT IS CHECKED AGAINST

		taskList.push((args, next) => {
			const { checkedAgainst } = methodSpecification;
			if (!checkedAgainst) {
				next('', args);
				return;
			}
			const localCallback = (err, reference) => next(err, { ...args, reference });
			callPlugin({ pluginKind, pluginName, methodName: checkedAgainst }, localCallback);
		});

		// --------------------------------------------------
		// CHECK THE RESULT

		taskList.push((args, next) => {
			const { result, reference } = args;
			const problemText = checkResult({
				pluginKind,
				pluginName,
				methodSpecification,
				request,
				result,
				reference,
			});
			next(problemText && `${where}: gave a wrong result: ${problemText}`, args);
		});

		pipeRunner(taskList.getList(), {}, (err, args) => callback(err, args.result));
	};

	return { callPlugin, listPlugins };
};

// --------------------------------------------------
// openPluginCaller({ extraPluginFolderList }, callback)

const openPluginCaller = ({ extraPluginFolderList }, callback) => {
	const missingFolderList = extraPluginFolderList.filter((pluginFolder) => !fs.existsSync(pluginFolder));
	if (missingFolderList.length > 0) {
		callback(`${moduleName}: extraPluginFolderList names what isn't there: ${missingFolderList.join(', ')}`);
		return;
	}
	const { err, pluginLib } = loadPluginLib({ pluginLibFolder: path.join(programFolder, 'pluginLib') });
	if (err) {
		callback(`${moduleName}: ${err}`);
		return;
	}
	callback('', makePluginCaller({ pluginFolderList: [programFolder, ...extraPluginFolderList], pluginLib }));
};

module.exports = { openPluginCaller };
