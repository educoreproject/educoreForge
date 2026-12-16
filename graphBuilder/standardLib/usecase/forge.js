'use strict';

// The EDUcore use cases: who does what with which data, and why.

const standardFacts = require('./standardFacts.json');
const makeReadSource = require('./lib/readSource');
const { addRelatedUseCases } = require('./lib/graph/addRelatedUseCases');
const { addUseCase } = require('./lib/graph/addUseCase');
const { findUnknownFields } = require('./lib/graph/findUnknownFields');
const { makeCitations } = require('./lib/graph/makeCitations');
const { makeDraft } = require('./lib/graph/makeDraft');
const { makeGraph } = require('./lib/graph/makeGraph');
const { makeSharedThings } = require('./lib/graph/makeSharedThings');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const shownFaultCount = 10;

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { vocabulary } = pluginLib;

		// The files state the version of the format they are written in, and not their own.
		const describeSource = ({ parsed, sourceLocation }, callback) => {
			callback('', {
				selfDescribedVersion: null,
				sourceFormat: 'json',
				sourceFiles: parsed.sourceFileNameList,
				sourceUrl: sourceLocation.upstreamUrl,
			});
		};

		const describeRoot = (request, callback) => callback('', {});

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { useCaseList, formatVersion, resolutionRegistry } = parsed;
			const draft = makeDraft();
			const { addSharedThing } = makeSharedThings({ useCaseList, draft });
			const { addCitations } = makeCitations({ resolutionRegistry, draft });

			useCaseList.forEach(({ sourceFileName, document }) =>
				addUseCase({ document, sourceFileName, formatVersion, draft, addSharedThing, addCitations }),
			);
			addRelatedUseCases({ useCaseList, draft });

			const { nodeList, edgeList, faultList: draftFaultList } = draft.finish();
			const unknownFieldList = useCaseList.flatMap(({ sourceFileName, document }) =>
				findUnknownFields({ found: document, kind: 'useCase', place: sourceFileName }),
			);
			const faultList = [...unknownFieldList, ...draftFaultList];
			if (faultList.length > 0) {
				const shownList = faultList.slice(0, shownFaultCount);
				callback(`${moduleName}: ${faultList.length} faults in the source:\n${shownList.join('\n')}`);
				return;
			}

			makeGraph({ nodeList, edgeList, standardSource: standardFacts.standardSource, graphKit, vocabulary });
			callback('', {});
		};

		return pluginLib.completeForge({
			standardFacts,
			readSource: makeReadSource({ pluginLib }),
			describeSource,
			describeRoot,
			buildGraph,
		});
	};

module.exports = moduleFunction({ moduleName });
