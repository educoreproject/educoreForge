'use strict';

// Can the use case documents be rebuilt from the graph?

const { faultText } = require('../../frameworkLib/faultText');
const standardFacts = require('./standardFacts.json');
const makeReadSource = require('./lib/readSource');
const { addDocument } = require('./lib/promotion/addDocument');
const comparisonFacts = require('./lib/promotion/comparisonFacts.json');
const { readGraphStatements } = require('./lib/promotion/readGraphStatements');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { addStatement, completePromotion } = pluginLib;
		const readSource = makeReadSource({ pluginLib });

		const describeFaults = ({ faultList, where }) =>
			faultList.length > 0 ? `${moduleName}: ${faultText({ faultList, where })}` : '';

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readSource({ sourcePath: sourceFolder }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { useCaseList, resolutionRegistry, formatVersion } = result.parsed;
				const statementByKey = new Map();
				const addOmitted = (statementKey, omittedKind) =>
					addStatement({ statementByKey, statementKey, statement: { omittedKind } });

				const faultList = [
					...useCaseList.flatMap(({ document }) => addDocument({ document, statementByKey, addStatement })),
					...Object.keys(resolutionRegistry).map((entryName) => addOmitted(`registry|${entryName}`, 'registryEntry')),
					addOmitted(`format|${formatVersion}`, 'formatSchema'),
				].filter(Boolean);
				callback(describeFaults({ faultList, where: 'the source' }), { statementByKey });
			});
		};

		const readStatementsOfGraph = ({ nodeList, edgeList }, callback) => {
			const { stableUriPropertyName } = standardFacts;
			const { statementByKey, faultList } = readGraphStatements({ nodeList, edgeList, stableUriPropertyName, addStatement });
			callback(describeFaults({ faultList, where: 'the graph' }), { statementByKey, rebuiltFileList: [] });
		};

		return completePromotion({
			comparisonFacts,
			readSourceStatements,
			readGraphStatements: readStatementsOfGraph,
		});
	};

module.exports = moduleFunction({ moduleName });
