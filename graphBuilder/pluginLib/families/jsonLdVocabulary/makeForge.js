'use strict';

const makeReadVocabulary = require('./lib/readVocabulary');
const makeVocabularyWalk = require('./lib/vocabularyWalk');
const { termKindList } = require('./lib/vocabularyRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, vocabularyProfile, hubFacts }) => {
		const readVocabulary = makeReadVocabulary({ readJson: pluginLib.readJson, vocabularyProfile });
		const { walkVocabulary } = makeVocabularyWalk({
			vocabulary: pluginLib.vocabulary,
			standardSource: standardFacts.standardSource,
			vocabularyProfile,
		});

		// --------------------------------------------------
		// READ

		const readSource = ({ sourcePath }, callback) => {
			readVocabulary({ sourcePath }, (err, parsed) => {
				callback(err && `${moduleName}: ${err}`, { parsed });
			});
		};

		// The file doesn't state its version.
		const describeSource = ({ sourceLocation }, callback) => {
			callback('', {
				selfDescribedVersion: null,
				sourceFormat: 'json-ld',
				sourceFiles: [standardFacts.sourceFileName],
				sourceUrl: sourceLocation.upstreamUrl,
			});
		};

		// --------------------------------------------------
		// BUILD

		// The foreign entries are kept whole on the root: they are the source's words about terms of others.
		const describeRoot = ({ parsed }, callback) => {
			const countList = termKindList.map(({ entryType, noun }) => {
				const count = parsed.nativeEntryList.filter((entry) => entry['@type'] === entryType).length;
				return `${count} ${noun}`;
			});
			const foreignTermEntryList = parsed.foreignEntryList.map(({ '@id': iri, ...statements }) => ({ iri, statements }));
			callback('', {
				description: `${vocabularyProfile.descriptionSubject} — ${countList.join(', ')}`,
				extraProperties: { foreignTermEntryList: JSON.stringify(foreignTermEntryList) },
			});
		};

		const buildGraph = ({ parsed, graphKit }, callback) => {
			walkVocabulary({ nativeEntryList: parsed.nativeEntryList, graphKit });
			callback('', {});
		};

		const describeHub = (request, callback) => callback('', { hubFacts });

		return pluginLib.completeForge({
			standardFacts,
			readSource,
			describeSource,
			describeRoot,
			buildGraph,
			...(hubFacts && { describeHub }),
		});
	};

module.exports = moduleFunction({ moduleName });
