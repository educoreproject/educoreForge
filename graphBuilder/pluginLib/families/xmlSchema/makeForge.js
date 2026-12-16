'use strict';

// The forge of a standard published as XML Schema files. What differs between two such standards is in
// the xmlSchemaProfile:
//
//     schemaSetList          [{ schemaSetName, entryFileList }]   the files to start from
//     filePathByLocation     the file of a schemaLocation that isn't a path in the folder
//     foreignNamespaceList   [{ namespace, reason }]   others' namespaces, not followed
//     excludedFileList       [{ filePath, reason }]    files in the folder that aren't used
//     labelByNodeKind        the label of each kind of node

const makeReadSource = require('./lib/readSource');
const { describeFaults } = require('./lib/describeFaults');
const { listRecords } = require('./lib/listRecords');
const { makeNameResolver } = require('./lib/makeNameResolver');
const { addNodes } = require('./lib/addNodes');
const { addReferences } = require('./lib/addReferences');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, xmlSchemaProfile }) => {
		const { foreignNamespaceList, labelByNodeKind } = xmlSchemaProfile;

		const readSource = makeReadSource({ pluginLib, xmlSchemaProfile });

		// Each schema states a version of its own in its namespace, so the whole states none.
		const describeSource = ({ parsed, sourceLocation }, callback) => {
			callback('', {
				selfDescribedVersion: null,
				sourceFormat: 'xsd-schema-sets',
				sourceFiles: parsed.schemaFileList.map(({ filePath }) => filePath),
				sourceUrl: sourceLocation.upstreamUrl,
			});
		};

		const describeRoot = (request, callback) => callback('', {});

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { recordList, referenceList, faultList: placeFaultList } = listRecords({
				schemaFileList: parsed.schemaFileList,
				standardKey: standardFacts.standardKey,
				rootStableId: graphKit.rootStableId,
			});
			const { resolveName, faultList: nameFaultList } = makeNameResolver({ recordList, foreignNamespaceList });

			addNodes({ recordList, resolveName, labelByNodeKind, graphKit });
			const { faultList: referenceFaultList } = addReferences({ referenceList, resolveName, graphKit });

			const faultText = describeFaults({ faultList: [...placeFaultList, ...nameFaultList, ...referenceFaultList] });
			callback(faultText && `${moduleName}: ${faultText}`, {});
		};

		return pluginLib.completeForge({ standardFacts, readSource, describeSource, describeRoot, buildGraph });
	};

module.exports = moduleFunction({ moduleName });
