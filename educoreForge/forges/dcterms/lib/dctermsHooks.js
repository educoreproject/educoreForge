'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// dctermsHooks.js — the H2/H3 hook set for the DCMI Metadata Terms forge (odite P1b; SPEC-forgeFramework-v1.md §5).
//   sourceLoaderList   the strict N-Triples reader (lib/nTriplesLoader.js), admitting exactly the profile's language tags and datatypes;
//                      and the snapshot's provenance record, for its upstreamUrl
//   describeSource     PURE. The file states no release (its dcterms:modified 2012-06-14 is the namespace's last term change), so
//                      selfDescribedVersion is null and the framework stamps 'DCMI Metadata Terms 2020-01-20' from standardSourceLocation
//                      (versionSource 'provenance-file').
//   describeRoot       PURE. Nothing: the namespace node has no rdfs:comment, and a new forge's root carries no extra property, so its
//                      three statements are omitted by declaration (README_identityRules.md; DECOROUS_INKWELL ruling B, 2026-12-03).
//   emitContractGraph  the walk (lib/dctermsWalk.js)

const fs = require('fs');
const path = require('path');
const nTriplesLoader = require('./nTriplesLoader');
const dctermsWalk = require('./dctermsWalk');
const sourceProfile = require('./dctermsSourceProfile.json');

const LOADER_NAME = Object.freeze({ N_TRIPLES: 'nTriples', SOURCE_LOCATION: 'sourceLocation' });
const SOURCE_FORMAT = 'n-triples';
const LOCATION_FILE_NAME = 'standardSourceLocation';
const LOCATION_URL_PATTERN = /^upstreamUrl:[ \t]*(\S+)[ \t]*$/m;

// loadSourceLocation — the snapshot's provenance record, for its upstreamUrl (the SCD loader's form): callback(errString, { upstreamUrl })
const loadSourceLocation = ({ sourcePath, additionalSourceInputPathByName, xLog }, callback) => {
	const locationPath = path.join(path.dirname(sourcePath), LOCATION_FILE_NAME);
	if (!fs.existsSync(locationPath)) {
		callback(`${moduleName} REFUSED: '${locationPath}' is absent; the snapshot's provenance record names its upstreamUrl`);
		return;
	}
	const urlMatch = fs.readFileSync(locationPath, 'utf8').match(LOCATION_URL_PATTERN);
	if (urlMatch === null) {
		callback(`${moduleName} REFUSED: '${locationPath}' has no 'upstreamUrl:' line`);
		return;
	}
	callback('', { upstreamUrl: urlMatch[1] });
};

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	() => {
		const describeSource = ({ parsed }) => ({
			selfDescribedVersion: null,
			sourceFormat: SOURCE_FORMAT,
			sourceFiles: [parsed[LOADER_NAME.N_TRIPLES].sourceFileName],
			sourceUrl: parsed[LOADER_NAME.SOURCE_LOCATION].upstreamUrl,
		});

		const describeRoot = ({ parsed, metadata }) => ({});

		const emitContractGraph = ({ parsed, metadata, kit }) => dctermsWalk.emitContractGraph({ loaded: parsed[LOADER_NAME.N_TRIPLES], sourceProfile, kit });

		return {
			sourceLoaderList: [
				{ loaderName: LOADER_NAME.N_TRIPLES, load: nTriplesLoader.loadSourceWith({ admittedLanguageTagList: sourceProfile.admittedLanguageTagList, admittedDatatypeIriList: sourceProfile.admittedDatatypeIriList }) },
				{ loaderName: LOADER_NAME.SOURCE_LOCATION, load: loadSourceLocation },
			],
			describeSource,
			emitContractGraph,
			describeRoot,
		};
	};

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
