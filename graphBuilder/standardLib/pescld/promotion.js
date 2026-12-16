'use strict';

const path = require('path');

const { runAtMost } = require('../../frameworkLib/runAtMost');
const standardFacts = require('./standardFacts.json');
const sourceProfile = require('./sourceProfile.json');
const comparisonFacts = require('./comparisonFacts.json');
const makeReadSource = require('./lib/readSourceStatements');
const makeReadGraph = require('./lib/readGraphStatements');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 4;

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { readCsv, collectStatements, sortGraph, completePromotion } = pluginLib;
		const { rootStableId, stableUriPropertyName } = standardFacts;
		const { shapeFileName, namespaceFileName, metadataFileName, profileFileNameList } = sourceProfile;
		const readSource = makeReadSource({ collectStatements, sourceProfile, rootStableId });
		const readGraph = makeReadGraph({ collectStatements, sortGraph, sourceProfile, stableUriPropertyName });

		const readSourceStatements = ({ sourceFolder }, callback) => {
			const sourceFileNameList = [shapeFileName, namespaceFileName, metadataFileName, ...profileFileNameList];
			const itemList = sourceFileNameList.map((sourceFileName) => ({ filePath: path.join(sourceFolder, sourceFileName) }));

			runAtMost({ limit: openFileLimit, itemList, worker: readCsv }, (err, resultList) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const [shapeFile, namespaceFile, metadataFile, ...profileFileList] = resultList.map(({ headerList, rowList }, index) => ({
					headerList,
					rowList: rowList.map((row) => ({ ...row, sourceFileName: sourceFileNameList[index] })),
				}));
				const { statementByKey, describeFaults } = readSource({ shapeFile, namespaceFile, metadataFile, profileFileList });
				callback(describeFaults({ where: 'the source' }), { statementByKey });
			});
		};

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const { statementByKey, describeFaults } = readGraph({ nodeList, edgeList });
			callback(describeFaults({ where: 'the graph' }), { statementByKey, rebuiltFileList: [] });
		};

		return completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
