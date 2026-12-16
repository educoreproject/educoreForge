'use strict';

const path = require('path');
const standardFacts = require('./standardFacts.json');
const comparisonFacts = require('./lib/promotion/comparisonFacts.json');
const { rebuildOntology } = require('./lib/promotion/rebuildOntology');
const { readTreeStatements } = require('./lib/promotion/readTreeStatements');
const { writeXml } = require('./lib/promotion/writeXml');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const shownFaultCount = 10;

const describeFaults = ({ faultList, where }) =>
	faultList.length > 0
		? `${moduleName}: ${faultList.length} faults in ${where}:\n${faultList.slice(0, shownFaultCount).join('\n')}`
		: '';

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { readXml, addStatement, completePromotion } = pluginLib;

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readXml({ filePath: path.join(sourceFolder, standardFacts.sourceFileName) }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { statementByKey, faultList } = readTreeStatements({ root: result.root, addStatement, isRepeatAllowed: true });
				callback(describeFaults({ faultList, where: 'the source' }), { statementByKey });
			});
		};

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const { faultList: looseList, root, unreadList } = rebuildOntology({ nodeList, edgeList });
			if (looseList.length > 0) {
				callback(describeFaults({ faultList: looseList, where: 'the graph' }));
				return;
			}
			const { statementByKey, faultList } = readTreeStatements({ root, addStatement, isRepeatAllowed: false });
			const unreadFaultList = unreadList
				.map((partList) => addStatement({ statementByKey, statementKey: ['unread', ...partList].join('|'), statement: {} }))
				.filter((fault) => fault !== '');
			callback(describeFaults({ faultList: [...faultList, ...unreadFaultList], where: 'the graph' }), {
				statementByKey,
				rebuiltFileList: [{ fileName: standardFacts.sourceFileName, text: writeXml({ root }) }],
			});
		};

		return completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
