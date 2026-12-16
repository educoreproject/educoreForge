'use strict';

const standardFacts = require('./standardFacts.json');
const sourceProfile = require('./sourceProfile.json');
const comparisonFacts = require('./comparisonFacts.json');
const makeReadFiles = require('./lib/readSource');
const makeReadSource = require('./lib/readSourceStatements');
const makeReadGraph = require('./lib/readGraphStatements');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { collectStatements, sortGraph, writeTerm, completePromotion } = pluginLib;
		const { rootStableId, stableUriPropertyName } = standardFacts;
		const { sourceFileNameList } = sourceProfile;
		const readFiles = makeReadFiles({ pluginLib, sourceFileNameList });
		const readSource = makeReadSource({ collectStatements, writeTerm, sourceProfile, rootStableId });
		const readGraph = makeReadGraph({ collectStatements, sortGraph, writeTerm, sourceProfile, stableUriPropertyName });

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readFiles({ sourcePath: sourceFolder }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { statementByKey, describeFaults } = readSource(result.parsed);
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
