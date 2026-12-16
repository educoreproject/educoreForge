'use strict';

const path = require('path');
const { faultText } = require('../../frameworkLib/faultText');
const standardFacts = require('./standardFacts.json');
const comparisonFacts = require('./lib/promotion/comparisonFacts.json');
const { rebuildOntology } = require('./lib/promotion/rebuildOntology');
const { readTreeStatements } = require('./lib/promotion/readTreeStatements');
const { writeXml } = require('./lib/promotion/writeXml');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { readXml, collectStatements, completePromotion } = pluginLib;
		const withModuleName = (fault) => fault && `${moduleName}: ${fault}`;

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readXml({ filePath: path.join(sourceFolder, standardFacts.sourceFileName) }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { statementByKey, describeFaults } = readTreeStatements({ root: result.root, collectStatements, isRepeatAllowed: true });
				callback(withModuleName(describeFaults({ where: 'the source' })), { statementByKey });
			});
		};

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const { faultList, root, unreadList } = rebuildOntology({ nodeList, edgeList });
			if (faultList.length > 0) {
				callback(withModuleName(faultText({ faultList, where: 'the graph' })));
				return;
			}
			const { statementByKey, addUnread, describeFaults } = readTreeStatements({ root, collectStatements, isRepeatAllowed: false });
			unreadList.forEach((partList) => addUnread(...partList));
			callback(withModuleName(describeFaults({ where: 'the graph' })), {
				statementByKey,
				rebuiltFileList: [{ fileName: standardFacts.sourceFileName, text: writeXml({ root }) }],
			});
		};

		return completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
