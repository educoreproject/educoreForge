'use strict';

const path = require('path');

const makeReadSource = require('./lib/promotion/readSourceTables');
const makeReadGraph = require('./lib/promotion/readGraphTables');
const { comparisonVersion, comparisonLimitText, omittedKindList, omissionText } = require('./lib/promotion/comparisonFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// The promotion plugin of a standard published as captioned HTML tables in a Markdown document.
const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, tableProfile }) => {
		const { readText, collectStatements, sortGraph, completePromotion } = pluginLib;
		const { sourceFileName, stableUriPropertyName, rootStableId } = standardFacts;
		const readSource = makeReadSource({ collectStatements, tableProfile, rootStableId });
		const readGraph = makeReadGraph({ collectStatements, sortGraph, tableProfile, stableUriPropertyName });

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readText({ filePath: path.join(sourceFolder, sourceFileName) }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { statementByKey, describeFaults } = readSource({ sourceText: result.text });
				callback(describeFaults({ where: 'the source' }), { statementByKey });
			});
		};

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const { statementByKey, describeFaults } = readGraph({ nodeList, edgeList });
			callback(describeFaults({ where: 'the graph' }), { statementByKey, rebuiltFileList: [] });
		};

		return completePromotion({
			comparisonFacts: { comparisonVersion, comparisonLimitText, omittedKindList, omissionText },
			readSourceStatements,
			readGraphStatements,
		});
	};

module.exports = moduleFunction({ moduleName });
