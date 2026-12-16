'use strict';

const path = require('path');

const { tablesFileName, rowsFileName } = require('./repairRules.json');
const comparisonFacts = require('./comparisonFacts.json');
const readReferenceFiles = require('./lib/readReferenceFiles');
const makeReadSource = require('./lib/readSourceStatements');
const makeReadGraph = require('./lib/readGraphStatements');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { readText, collectStatements, completePromotion } = pluginLib;
		const readFiles = readReferenceFiles({ readText });
		const readSource = makeReadSource({ collectStatements });
		const readGraph = makeReadGraph({ collectStatements });

		const readSourceStatements = ({ sourceFolder, baseNodeList }, callback) => {
			const request = {
				tablesFilePath: path.join(sourceFolder, tablesFileName),
				rowsFilePath: path.join(sourceFolder, rowsFileName),
			};
			readFiles(request, (err, referenceFiles) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { statementByKey, describeFaults } = readSource({ ...referenceFiles, baseNodeList });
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
