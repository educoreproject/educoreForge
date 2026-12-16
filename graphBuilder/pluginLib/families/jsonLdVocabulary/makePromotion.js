'use strict';

const path = require('path');
const makeReadVocabulary = require('./lib/readVocabulary');
const readSourceEntries = require('./lib/promotion/readSourceEntries');
const makeReadGraph = require('./lib/promotion/readGraph');
const comparisonFacts = require('./lib/promotion/comparisonFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const shownFaultCount = 10;

// The promotion plugin of a JSON-LD vocabulary.
const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, vocabularyProfile }) => {
		const { readJson, addStatement, completePromotion, vocabulary } = pluginLib;
		const readVocabulary = makeReadVocabulary({ readJson, vocabularyProfile });
		const { stableUriPropertyName, sourceFileName } = standardFacts;
		const readGraph = makeReadGraph({ addStatement, vocabulary, vocabularyProfile, stableUriPropertyName });

		const describeFaults = ({ faultList, where }) =>
			faultList.length > 0
				? `${moduleName}: ${faultList.length} faults in ${where}:\n${faultList.slice(0, shownFaultCount).join('\n')}`
				: '';

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readVocabulary({ sourcePath: path.join(sourceFolder, sourceFileName) }, (err, entryLists) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { statementByKey, faultList } = readSourceEntries({ addStatement, ...entryLists });
				callback(describeFaults({ faultList, where: 'the source' }), { statementByKey });
			});
		};

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const { statementByKey, faultList } = readGraph({ nodeList, edgeList });
			callback(describeFaults({ faultList, where: 'the graph' }), { statementByKey, rebuiltFileList: [] });
		};

		return completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
