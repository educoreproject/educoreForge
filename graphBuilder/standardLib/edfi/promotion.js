'use strict';

// Can the model and the descriptor values be rebuilt from the graph?

const { faultText } = require('../../frameworkLib/faultText');
const comparisonFacts = require('./lib/promotion/comparisonFacts.json');
const { listGraphStatements } = require('./lib/promotion/listGraphStatements');
const makeSourceFolderReader = require('./lib/promotion/readSourceFolder');
const { stableUriPropertyName } = require('./standardFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { addStatement, completePromotion, readText } = pluginLib;
		const { readSourceFolder } = makeSourceFolderReader({ readText, addStatement });

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const statementByKey = new Map();
			const faultList = listGraphStatements({ nodeList, edgeList, stableUriPropertyName })
				.map(({ statementKey, statement }) => addStatement({ statementByKey, statementKey, statement }))
				.filter(Boolean);
			const err = faultList.length > 0 ? `${moduleName}: ${faultText({ faultList })}` : '';
			callback(err, { statementByKey, rebuiltFileList: [] });
		};

		return completePromotion({ comparisonFacts, readSourceStatements: readSourceFolder, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
