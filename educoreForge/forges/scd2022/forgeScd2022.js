'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// forgeScd2022.js — the SCD 2022 edition forge bundle on the Forge Framework (odite P1c, 2026-12-04): IEEE 1484.20.3-2022 Shareable
// Competency Definitions, from the community's open-source Markdown of the 2022 edition (snapshot 01, scd-staging fbf2a0f6), Clause 5
// tables only. The framework owns the pipeline, the root, the finalizers and the embed passes; this file owns only the wiring.
//   H1  lib/scd2022ForgeDeclaration.js   data
//   H2  lib/scd2022Hooks.js              the loaders, describeSource, describeRoot, emitContractGraph (lib/scd2022Walk.js)
//   H4  roundTripValidator.js            declared in parserDescriptor.ini

const path = require('path');
const forgeFramework = require(path.join(__dirname, '..', '..', 'lib', 'forge-framework', 'forge-framework'));
const forgeDeclaration = require('./lib/scd2022ForgeDeclaration');
const scd2022Hooks = require('./lib/scd2022Hooks')();

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ embedder } = {}) =>
		forgeFramework({ embedder }).injectStandardHooks({ forgeDeclaration, hooks: scd2022Hooks });

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
