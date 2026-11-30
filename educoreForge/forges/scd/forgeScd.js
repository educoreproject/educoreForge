'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// forgeScd.js — the SCD forge bundle on the Forge Framework (odite P1, 2026-11-30): IEEE 1484.20.3 Shareable Competency Definitions,
// working draft, from the open-source Markdown's Clause 5 and Clause 8 tables (snapshot 01, scd-staging 439f092f). The framework owns
// the pipeline, the root, the finalizers and the embed passes; this file owns only the wiring.
//   H1  lib/scdForgeDeclaration.js   data
//   H2  lib/scdHooks.js              the loaders, describeSource, describeRoot, emitContractGraph (lib/scdWalk.js)
//   H4  roundTripValidator.js        declared in parserDescriptor.ini

const path = require('path');
const forgeFramework = require(path.join(__dirname, '..', '..', 'lib', 'forge-framework', 'forge-framework'));
const forgeDeclaration = require('./lib/scdForgeDeclaration');
const scdHooks = require('./lib/scdHooks')();

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ embedder } = {}) =>
		forgeFramework({ embedder }).injectStandardHooks({ forgeDeclaration, hooks: scdHooks });

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
