'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scd2022Hooks.js — the H2/H3 hook set for the SCD 2022 edition forge (odite P1c; SPEC-forgeFramework-v1.md §5). Derived from
// forges/scd/lib/scdHooks.js (untouched): only the loader, the walk and the loader name differ.
//   sourceLoaderList   scd2022Tables (lib/scd2022TableLoader.js): every captioned table of the Markdown, verbatim, read strictly;
//                      sourceLocation: the snapshot's upstreamUrl
//   describeSource     PURE. The Markdown states no version of its own (line 3 says it is not the consensus standard document), so
//                      selfDescribedVersion is null and the framework stamps the 2022 label from standardSourceLocation
//                      (versionSource 'provenance-file'). sourceUrl is the pinned upstream commit, read from that same file.
//   describeRoot       PURE. No description: SCD's own scope text is prose outside the tables the forge reads.
//   emitContractGraph  the walk (lib/scd2022Walk.js)

const fs = require('fs');
const path = require('path');
const scd2022TableLoader = require('./scd2022TableLoader');
const scd2022Walk = require('./scd2022Walk');

const LOADER_NAME = Object.freeze({ SCD_TABLES: 'scd2022Tables', SOURCE_LOCATION: 'sourceLocation' });
const SOURCE_FORMAT = 'markdown-html-tables';
const LOCATION_FILE_NAME = 'standardSourceLocation';
const LOCATION_URL_PATTERN = /^upstreamUrl:[ \t]*(\S+)[ \t]*$/m;

// loadSourceLocation — the snapshot's provenance record, for its upstreamUrl (the CTDL-family loader's form): callback(errString, { upstreamUrl })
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
			sourceFiles: [parsed[LOADER_NAME.SCD_TABLES].sourceFileName],
			sourceUrl: parsed[LOADER_NAME.SOURCE_LOCATION].upstreamUrl,
		});

		const describeRoot = ({ parsed, metadata }) => ({});

		const emitContractGraph = ({ parsed, metadata, kit }) => scd2022Walk.emitContractGraph({ loaded: parsed[LOADER_NAME.SCD_TABLES], kit });

		return {
			sourceLoaderList: [
				{ loaderName: LOADER_NAME.SCD_TABLES, load: scd2022TableLoader.loadSource },
				{ loaderName: LOADER_NAME.SOURCE_LOCATION, load: loadSourceLocation },
			],
			describeSource,
			emitContractGraph,
			describeRoot,
		};
	};

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
