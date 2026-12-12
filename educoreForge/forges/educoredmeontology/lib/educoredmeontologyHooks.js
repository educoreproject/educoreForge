'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// educoredmeontologyHooks.js — the H2/H3 hook set for the EDUcoreDmeOntology forge (educoreOntologyForge Phase 3; SPEC-forgeFramework-v1.md §5).
//   sourceLoaderList   the snapshot (both Turtle files through lib/turtle-reader, the version and its guards) and the address scheme
//                      (lib/edc-uri/uriScheme.json, read for the naming rule)
//   describeSource     PURE. The ontology states its version (owl:versionIRI .../0.1), so selfDescribedVersion is that, and the framework
//                      checks it against standardSourceLocation's publishedVersion. It is not published at a URL yet: sourceUrl null.
//   describeRoot       PURE. Nothing: a new forge's root carries no extra property; the header statements ride on the header nodes.
//   emitContractGraph  the walk (lib/educoredmeontologyWalk.js)

const educoredmeontologyTurtleLoader = require('./educoredmeontologyTurtleLoader');
const educoredmeontologyWalk = require('./educoredmeontologyWalk');
const sourceProfile = require('./educoredmeontologySourceProfile.json');
const forgeDeclaration = require('./educoredmeontologyForgeDeclaration');

const LOADER_NAME = Object.freeze({ ONTOLOGY_SNAPSHOT: 'ontologySnapshot', ADDRESS_SCHEME: 'addressScheme' });
const SOURCE_FORMAT = 'turtle';

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	() => {
		const describeSource = ({ parsed }) => ({
			selfDescribedVersion: parsed[LOADER_NAME.ONTOLOGY_SNAPSHOT].version,
			sourceFormat: SOURCE_FORMAT,
			sourceFiles: parsed[LOADER_NAME.ONTOLOGY_SNAPSHOT].fileReadingList.map((oneReading) => oneReading.sourceFileName),
			sourceUrl: null,
		});

		const describeRoot = ({ parsed, metadata }) => ({});

		const emitContractGraph = ({ parsed, metadata, kit }) => educoredmeontologyWalk.emitContractGraph({
			loaded: parsed[LOADER_NAME.ONTOLOGY_SNAPSHOT],
			reservedFirstSegmentList: parsed[LOADER_NAME.ADDRESS_SCHEME].reservedFirstSegmentList,
			sourceProfile,
			standardSource: forgeDeclaration.standardSource,
			kit,
		});

		return {
			sourceLoaderList: [
				{ loaderName: LOADER_NAME.ONTOLOGY_SNAPSHOT, load: educoredmeontologyTurtleLoader.loadSnapshotWith({ sourceProfile }) },
				{ loaderName: LOADER_NAME.ADDRESS_SCHEME, load: educoredmeontologyTurtleLoader.loadAddressScheme },
			],
			describeSource,
			emitContractGraph,
			describeRoot,
		};
	};

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
