'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// forgeDcterms.js — the DCMI Metadata Terms forge bundle on the Forge Framework (odite P1b, 2026-12-03): the http://purl.org/dc/terms/
// namespace, release 2020-01-20, from DCMI's own N-Triples (snapshot 01). The framework owns the pipeline, the root, the finalizers and
// the embed passes; this file owns only the wiring.
//   H1  lib/dctermsForgeDeclaration.js   data
//   H2  lib/dctermsHooks.js              the loaders, describeSource, describeRoot, emitContractGraph (lib/dctermsWalk.js)
//   H4  roundTripValidator.js            declared in parserDescriptor.ini

const path = require('path');
const forgeFramework = require(path.join(__dirname, '..', '..', 'lib', 'forge-framework', 'forge-framework'));
const forgeDeclaration = require('./lib/dctermsForgeDeclaration');
const dctermsHooks = require('./lib/dctermsHooks')();

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ embedder } = {}) =>
		forgeFramework({ embedder }).injectStandardHooks({ forgeDeclaration, hooks: dctermsHooks });

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
