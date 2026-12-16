'use strict';

// Can the specification file be rebuilt from the graph?

const { faultText } = require('../../frameworkLib/faultText');
const path = require('path');

const comparisonFacts = require('./lib/promotion/comparisonFacts.json');
const { listGraphStatements } = require('./lib/promotion/listGraphStatements');
const { listSourceStatements } = require('./lib/promotion/listSourceStatements');
const { sourceFileName, stableUriPropertyName } = require('./standardFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { addStatement, completePromotion, readText } = pluginLib;

		const collect = (statementList) => {
			const statementByKey = new Map();
			const faultList = statementList
				.map(({ statementKey, statement }) => addStatement({ statementByKey, statementKey, statement }))
				.filter(Boolean);
			const err = faultList.length > 0 ? `${moduleName}: ${faultText({ faultList })}` : '';
			return { err, statementByKey };
		};

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readText({ filePath: path.join(sourceFolder, sourceFileName) }, (readError, result) => {
				if (readError) {
					callback(`${moduleName}: ${readError}`);
					return;
				}
				const { err, statementByKey } = collect(listSourceStatements({ text: result.text, fileName: sourceFileName }));
				callback(err, { statementByKey });
			});
		};

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const { statementList, rebuiltText } = listGraphStatements({
				...{ nodeList, edgeList, stableUriPropertyName },
				fileName: sourceFileName,
			});
			const { err, statementByKey } = collect(statementList);
			callback(err, { statementByKey, rebuiltFileList: [{ fileName: sourceFileName, text: rebuiltText }] });
		};

		return completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
