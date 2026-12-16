'use strict';

const path = require('path');

const { runAtMost } = require('../../../../frameworkLib/runAtMost');
const { tableList } = require('./guideTables.json');
const comparisonFacts = require('./comparisonFacts.json');
const makeReadSource = require('./lib/readSourceStatements');
const makeReadGraph = require('./lib/readGraphStatements');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 3;

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { readText, collectStatements, completePromotion } = pluginLib;
		const readSource = makeReadSource({ collectStatements });
		const readGraph = makeReadGraph({ collectStatements });

		const readSourceStatements = ({ sourceFolder }, callback) => {
			const itemList = tableList.map(({ fileName }) => ({ filePath: path.join(sourceFolder, fileName) }));
			runAtMost({ limit: openFileLimit, itemList, worker: readText }, (err, textList) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const fileList = tableList.map((table, index) => ({ ...table, text: textList[index].text }));
				const { statementByKey, describeFaults } = readSource({ fileList });
				callback(describeFaults({ where: 'the source' }), { statementByKey });
			});
		};

		const readGraphStatements = (request, callback) => {
			const { statementByKey, describeFaults } = readGraph(request);
			callback(describeFaults({ where: 'the graph' }), { statementByKey, rebuiltFileList: [] });
		};

		return completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
