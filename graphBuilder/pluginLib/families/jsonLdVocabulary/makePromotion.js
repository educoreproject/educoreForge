'use strict';

const path = require('path');
const makeReadVocabulary = require('./lib/readVocabulary');
const readSourceEntries = require('./lib/promotion/readSourceEntries');
const makeReadGraph = require('./lib/promotion/readGraph');
const comparisonFacts = require('./lib/promotion/comparisonFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// The promotion plugin of a JSON-LD vocabulary.
const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, vocabularyProfile }) => {
		const { readJson, collectStatements, completePromotion, vocabulary } = pluginLib;
		const readVocabulary = makeReadVocabulary({ readJson, vocabularyProfile });
		const { stableUriPropertyName, sourceFileName } = standardFacts;
		const readGraph = makeReadGraph({ collectStatements, vocabulary, vocabularyProfile, stableUriPropertyName });

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readVocabulary({ sourcePath: path.join(sourceFolder, sourceFileName) }, (err, entryLists) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { statementByKey, describeFaults } = readSourceEntries({ collectStatements, ...entryLists });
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
