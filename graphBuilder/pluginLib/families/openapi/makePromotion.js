'use strict';

const makeReadDocuments = require('./lib/readDocuments');
const makeReadSourceDocuments = require('./lib/promotion/readSourceDocuments');
const makeReadGraph = require('./lib/promotion/readGraph');
const { comparisonFactsBySourceLayout } = require('./lib/promotion/comparisonFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const keywordTableBySourceLayout = {
	referencedSingleFile: require('./lib/referencedKeywords.json').keywordTableByPosition,
	dereferencedMultiFile: require('./lib/dereferenced/dereferencedKeywords.json').keywordTableByPosition,
};

const shownFaultCount = 10;

// The promotion plugin of an OpenAPI standard. One reader for the source and one for the graph serve both layouts: where the
// publisher's tool has put copies, the source's reader puts the $ref back first.
const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, openapiProfile }) => {
		const { readText, addStatement, completePromotion } = pluginLib;
		const { sourceFileName, stableUriPropertyName } = standardFacts;
		const { sourceFormat, sourceLayout } = openapiProfile;

		const readDocuments = makeReadDocuments({ readText });
		const readSourceDocuments = makeReadSourceDocuments({ addStatement, openapiProfile });
		const readGraph = makeReadGraph({
			addStatement,
			openapiProfile,
			keywordTableByPosition: keywordTableBySourceLayout[sourceLayout],
			stableUriPropertyName,
		});

		const describeFaults = ({ faultList, where }) =>
			faultList.length > 0
				? `${moduleName}: ${faultList.length} faults in ${where}:\n${faultList.slice(0, shownFaultCount).join('\n')}`
				: '';

		const readSourceStatements = ({ sourceFolder }, callback) => {
			const sourceFileNameList = sourceFileName ? [sourceFileName] : openapiProfile.sourceFileNameList;

			readDocuments({ sourceFolder, sourceFileNameList, sourceFormat }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { statementByKey, faultList } = readSourceDocuments(result);
				callback(describeFaults({ faultList, where: 'the source' }), { statementByKey });
			});
		};

		const readGraphStatements = ({ nodeList, edgeList }, callback) => {
			const { statementByKey, faultList } = readGraph({ nodeList, edgeList });
			callback(describeFaults({ faultList, where: 'the graph' }), { statementByKey, rebuiltFileList: [] });
		};

		return completePromotion({
			comparisonFacts: comparisonFactsBySourceLayout[sourceLayout],
			readSourceStatements,
			readGraphStatements,
		});
	};

module.exports = moduleFunction({ moduleName });
