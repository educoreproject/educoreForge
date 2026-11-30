'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdHooks.js — the H2/H3 hook set for the SCD forge bundle (odite P1; SPEC-forgeFramework-v1.md §5).
//   sourceLoaderList   ONE loader, scdTables (lib/scdTableLoader.js): every captioned table of the Markdown, verbatim, read strictly
//   describeSource     PURE. The Markdown states no version of its own (its filename says -2022, line 3 says it is not the consensus
//                      standard), so selfDescribedVersion is null and the framework stamps the working-draft label from
//                      standardSourceLocation (versionSource 'provenance-file'). sourceUrl is the pinned upstream commit, read from
//                      that same file by the framework's stamp, never hard-coded here.
//   describeRoot       PURE. No description: SCD's own scope text is prose outside the tables the forge reads.
//   emitContractGraph  the walk (lib/scdWalk.js)

const fs = require('fs');
const path = require('path');
const scdTableLoader = require('./scdTableLoader');
const scdWalk = require('./scdWalk');

const LOADER_NAME = Object.freeze({ SCD_TABLES: 'scdTables', SOURCE_LOCATION: 'sourceLocation' });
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

		const emitContractGraph = ({ parsed, metadata, kit }) => scdWalk.emitContractGraph({ loaded: parsed[LOADER_NAME.SCD_TABLES], kit });

		return {
			sourceLoaderList: [
				{ loaderName: LOADER_NAME.SCD_TABLES, load: scdTableLoader.loadSource },
				{ loaderName: LOADER_NAME.SOURCE_LOCATION, load: loadSourceLocation },
			],
			describeSource,
			emitContractGraph,
			describeRoot,
		};
	};

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
