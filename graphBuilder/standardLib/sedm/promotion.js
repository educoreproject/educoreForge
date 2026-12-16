'use strict';

// Can the element sheet and the domain structures be rebuilt from the graph?

const { faultText } = require('../../frameworkLib/faultText');
const standardFacts = require('./standardFacts.json');
const sourceProfile = require('./sourceProfile.json');
const structuresProfile = require('./structuresProfile.json');
const makeReadSource = require('./lib/readSource');
const { addSheetStatements } = require('./lib/promotion/addSheetStatements');
const { addStructuresStatements } = require('./lib/promotion/addStructuresStatements');
const comparisonFacts = require('./lib/promotion/comparisonFacts.json');
const { openGraph } = require('./lib/promotion/openGraph');
const { readElementNodes } = require('./lib/promotion/readElementNodes');
const { readItemNodes } = require('./lib/promotion/readItemNodes');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { addStatement, completePromotion } = pluginLib;
		const readSource = makeReadSource({ pluginLib, sourceProfile });

		const readSourceStatements = ({ sourceFolder }, callback) => {
			readSource({ sourcePath: sourceFolder }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { elementRowList, structures } = result.parsed;
				const statementByKey = new Map();
				// An element can have several rows, and they repeat most of what they say.
				const say = (partList, statement = {}) => statementByKey.set(partList.join('|'), statement);

				const { optionLinesByElementName, elementNames } = addSheetStatements({ elementRowList, sourceProfile, say });
				addStructuresStatements({ structures, structuresProfile, optionLinesByElementName, elementNames, say });
				callback('', { statementByKey });
			});
		};

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const statementByKey = new Map();
			const faultList = [];
			const say = (partList) => {
				const fault = addStatement({ statementByKey, statementKey: partList.join('|'), statement: {} });
				if (fault) {
					faultList.push(fault);
				}
			};

			const { stableUriPropertyName } = standardFacts;
			const graph = openGraph({ nodeList, edgeList, stableUriPropertyName, say });
			const { readTemplateReference } = readElementNodes({ graph, sourceProfile, say });
			const { readItemReference } = readItemNodes({ graph, structuresProfile, say });
			graph.referenceList.forEach((reference) => {
				const { from, locator } = reference;
				const isTemplateReference = from.role === 'DmeProperty' && locator === 'etlTemplate';
				(isTemplateReference ? readTemplateReference : readItemReference)(reference);
			});
			graph.sayWhatIsUnread();

			if (faultList.length > 0) {
				callback(`${moduleName}: ${faultText({ faultList, where: 'the graph' })}`);
				return;
			}
			callback('', { statementByKey, rebuiltFileList: [] });
		};

		return completePromotion({ comparisonFacts, readSourceStatements, readGraphStatements });
	};

module.exports = moduleFunction({ moduleName });
