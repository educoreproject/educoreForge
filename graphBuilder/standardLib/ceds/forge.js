'use strict';

const standardFacts = require('./standardFacts.json');
const hubFacts = require('./hubFacts.json');
const { termNamespace } = require('./lib/ontologyRules.json');
const makeReadOntology = require('./lib/readOntology');
const { makeEntities } = require('./lib/makeEntities');
const { makeRecords } = require('./lib/makeRecords');
const makeLayers = require('./layers/layers');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const readOntology = makeReadOntology({ readXml: pluginLib.readXml });

		// --------------------------------------------------
		// READ

		const readSource = ({ sourcePath }, callback) => {
			readOntology({ filePath: sourcePath }, (err, parsed) => {
				callback(err && `${moduleName}: ${err}`, { parsed });
			});
		};

		const describeSource = ({ parsed: { versionList } }, callback) => {
			if (versionList.length > 1) {
				callback(`${moduleName}: the source states ${versionList.length} versions`);
				return;
			}
			callback('', {
				selfDescribedVersion: versionList.length === 1 ? versionList[0] : null,
				sourceFormat: 'rdf-xml',
				sourceFiles: [standardFacts.sourceFileName],
				sourceUrl: termNamespace,
			});
		};

		// --------------------------------------------------
		// BUILD

		const describeRoot = ({ versionFacts }, callback) => {
			callback('', { description: `${standardFacts.standardDisplayName} ontology, version ${versionFacts.version}` });
		};

		const buildGraph = ({ parsed, versionFacts, graphKit }, callback) => {
			const { makeEntity } = makeEntities({ graphKit, standardSource: standardFacts.standardSource, hubVersion: versionFacts.version });
			const { makeTermRecords, makeVocabularyTerm } = makeRecords({ graphKit });
			parsed.termList.forEach((term) => {
				if (term.kind === 'vocabularyTerm') {
					makeVocabularyTerm(term);
					return;
				}
				makeEntity(term);
				makeTermRecords({ term, ownerCedsId: term.cedsId });
			});
			callback('', {});
		};

		return pluginLib.completeForge({
			standardFacts,
			readSource,
			describeSource,
			describeRoot,
			buildGraph,
			describeHub: (request, callback) => callback('', { hubFacts }),
			...makeLayers({ pluginLib }),
		});
	};

module.exports = moduleFunction({ moduleName });
