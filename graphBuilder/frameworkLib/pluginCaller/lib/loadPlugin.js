'use strict';

// Loads one plugin, hands it pluginLib, and refuses it if a method is missing or extra.

const { tryToRun } = require('./callMethod');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

//START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const listWrongMethods = ({ plugin, methodNameList }) => {
			if (plugin === null || typeof plugin !== 'object') {
				return ['it gave no methods'];
			}
			const missingList = methodNameList
				.filter((methodName) => typeof plugin[methodName] !== 'function')
				.map((methodName) => `it has no method ${methodName}`);
			const extraList = Object.keys(plugin)
				.filter((methodName) => !methodNameList.includes(methodName))
				.map((methodName) => `it has an extra method ${methodName}`);
			return [...missingList, ...extraList];
		};

		// loadPlugin({ filePath, methodNameList }) -> { err, plugin }
		const loadPlugin = ({ filePath, methodNameList }) => {
			const { thrownText, result: plugin } = tryToRun(() => require(filePath)({ pluginLib }));
			if (thrownText) {
				return { err: `could not be loaded: it ${thrownText}` };
			}
			const wrongList = listWrongMethods({ plugin, methodNameList });
			return wrongList.length > 0
				? { err: `could not be loaded: ${wrongList.join('; ')}` }
				: { err: '', plugin };
		};

		return { loadPlugin };
	};

//END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
