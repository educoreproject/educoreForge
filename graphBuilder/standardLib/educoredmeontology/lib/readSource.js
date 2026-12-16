'use strict';

// The ontology's Turtle files as { fileList: [{ sourceFileName, statementList }], iriByPrefix }
//
// The files are read as one graph, so a prefix must mean the same in both: it makes the stableIds.

const path = require('path');

const { runAtMost } = require('../../../frameworkLib/runAtMost');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 2;

const findPrefixFault = ({ resultList }) => {
	const prefixEntryList = resultList.flatMap(({ iriByPrefix }) => Object.entries(iriByPrefix));
	const iriByPrefix = Object.fromEntries(prefixEntryList);
	const [prefix, iri] = prefixEntryList.find(([prefix, iri]) => iriByPrefix[prefix] !== iri) || [];
	return prefix ? `the prefix ${prefix} is ${iri} in one file and ${iriByPrefix[prefix]} in another` : '';
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib, sourceFileNameList }) =>
	({ sourcePath }, callback) => {
		const itemList = sourceFileNameList.map((sourceFileName) => ({ filePath: path.join(sourcePath, sourceFileName) }));

		runAtMost({ limit: openFileLimit, itemList, worker: pluginLib.readTurtle }, (readError, resultList) => {
			const err = readError || findPrefixFault({ resultList });
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			const fileList = resultList.map(({ statementList }, index) => ({ sourceFileName: sourceFileNameList[index], statementList }));
			const iriByPrefix = Object.assign({}, ...resultList.map((result) => result.iriByPrefix));
			callback('', { parsed: { fileList, iriByPrefix } });
		});
	};

module.exports = moduleFunction({ moduleName });
