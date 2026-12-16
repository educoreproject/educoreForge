'use strict';

// The promotion plugin of a standard published as XML Schema files.

const makeReadSchemaTexts = require('./lib/readSchemaTexts');
const { describeFaults } = require('./lib/describeFaults');
const makeCollector = require('./lib/promotion/collectStatements');
const makeReadSourceFiles = require('./lib/promotion/readSourceFiles');
const makeReadGraph = require('./lib/promotion/readGraph');
const comparisonFacts = require('./lib/promotion/comparisonFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, xmlSchemaProfile }) => {
		const collectStatements = makeCollector(pluginLib);
		const readSchemaTexts = makeReadSchemaTexts({ pluginLib, xmlSchemaProfile });
		const readSourceFiles = makeReadSourceFiles({ collectStatements });
		const readGraph = makeReadGraph({
			collectStatements,
			stableUriPropertyName: standardFacts.stableUriPropertyName,
			foreignNamespaceList: xmlSchemaProfile.foreignNamespaceList,
		});

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readSchemaTexts({ sourcePath: sourceFolder }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { statementByKey, faultList } = readSourceFiles(result);
				const faultText = describeFaults({ faultList });
				callback(faultText && `${moduleName}: the source has ${faultText}`, { statementByKey });
			});
		};

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const { statementByKey, faultList } = readGraph({ nodeList, edgeList });
			const faultText = describeFaults({ faultList });
			callback(faultText && `${moduleName}: the graph has ${faultText}`, { statementByKey, rebuiltFileList: [] });
		};

		return pluginLib.completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
