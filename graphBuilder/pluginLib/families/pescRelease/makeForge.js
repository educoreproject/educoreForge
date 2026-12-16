'use strict';

// The forge of one PESC release. releaseProfile has the labelPrefix, which every label of its nodes
// starts with.

const makeReadSource = require('./lib/reader/readSource');
const { makeReferenceResolver } = require('./lib/references/makeReferenceResolver');
const { findOccurrences, isRootElement } = require('./lib/findOccurrences');
const { makeDocumentationBorrower } = require('./lib/borrowDocumentation');
const { makeGraphWriter } = require('./lib/graph/makeGraphWriter');
const { addReleaseAndFiles } = require('./lib/graph/addReleaseAndFiles');
const { addDefinitions } = require('./lib/graph/addDefinitions');
const { addOccurrences } = require('./lib/graph/addOccurrences');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, releaseProfile }) => {
		const readSource = makeReadSource({ pluginLib });

		// The files state no version and have no address: the release was put together from PESC's files.
		const describeSource = ({ parsed }, callback) => {
			callback('', {
				selfDescribedVersion: null,
				sourceFormat: 'pesc-xsd-release-folder',
				sourceFiles: [
					...parsed.schemaFileList.map(({ fileName }) => fileName),
					...standardFacts.extraSourceFileList.map(({ relativePath }) => relativePath),
				],
				sourceUrl: null,
			});
		};

		const describeRoot = (request, callback) => callback('', {});

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { definitionList, resolveReference } = makeReferenceResolver(parsed);
			const { occurrenceList, reachedDefinitionIds } = findOccurrences({ definitionList, resolveReference });
			const release = {
				definitionList,
				resolveReference,
				reachedDefinitionIds,
				occurrenceListByDeclaration: Map.groupBy(occurrenceList, ({ declarationId }) => declarationId),
				rootElementId: definitionList.find(isRootElement).idInRelease,
			};
			const writer = makeGraphWriter({
				standardKey: standardFacts.standardKey,
				labelPrefix: releaseProfile.labelPrefix,
				graphKit,
			});

			addReleaseAndFiles({ parsed, writer });
			const { faultList } = addDefinitions({ release, writer, ...makeDocumentationBorrower(parsed) });
			if (faultList.length > 0) {
				callback(`${moduleName}: ${faultList.join('\n')}`);
				return;
			}
			addOccurrences({ occurrenceList, writer });
			callback('', { sequenceGroups: writer.sequenceGroups });
		};

		return pluginLib.completeForge({ standardFacts, readSource, describeSource, describeRoot, buildGraph });
	};

module.exports = moduleFunction({ moduleName });
