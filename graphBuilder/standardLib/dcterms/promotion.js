'use strict';

const path = require('path');

const standardFacts = require('./standardFacts.json');
const termProfile = require('./termProfile.json');
const comparisonFacts = require('./comparisonFacts.json');
const makeReadSource = require('./lib/readSourceStatements');
const makeReadGraph = require('./lib/readGraphStatements');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { readText, collectStatements, sortGraph, writeTerm, completePromotion } = pluginLib;
		const { sourceFileName, stableUriPropertyName } = standardFacts;
		const readSource = makeReadSource({ collectStatements, termProfile });
		const readGraph = makeReadGraph({ collectStatements, sortGraph, writeTerm, termProfile, stableUriPropertyName });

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

		return completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
