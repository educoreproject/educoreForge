'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// forgeEducoredmeontology.js — the EDUcoreDmeOntology forge bundle on the Forge Framework (educoreOntologyForge Phase 3, 2026-12-12):
// EDUcore's own ontology, version 0.1, from its two Turtle files (snapshot 01). The framework owns the pipeline, the root, the
// finalizers and the embed passes; this file owns only the wiring.
//   H1  lib/educoredmeontologyForgeDeclaration.js   data
//   H2  lib/educoredmeontologyHooks.js              the loaders, describeSource, describeRoot, emitContractGraph (lib/educoredmeontologyWalk.js)
//   H4  roundTripValidator.js                       declared in parserDescriptor.ini

const path = require('path');
const forgeFramework = require(path.join(__dirname, '..', '..', 'lib', 'forge-framework', 'forge-framework'));
const forgeDeclaration = require('./lib/educoredmeontologyForgeDeclaration');
const educoredmeontologyHooks = require('./lib/educoredmeontologyHooks')();

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ embedder } = {}) =>
		forgeFramework({ embedder }).injectStandardHooks({ forgeDeclaration, hooks: educoredmeontologyHooks });

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
