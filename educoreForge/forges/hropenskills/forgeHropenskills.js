'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// forgeHropenskills.js — the HR Open Skills Proficiency API forge bundle on the Forge Framework (2026-11-17): the HR Open Skills
// OpenAPI 3.1 document's components.schemas, through the OpenAPI kit. The framework owns the pipeline, the root, the finalizers and
// the embed passes; the kit owns the loader, the walk and the round-trip pair; this file owns only the wiring.
//   H1  lib/hropenskillsForgeDeclaration.js   data
//   H2  lib/hropenskillsHooks.js              the kit's hooks over lib/hropenskillsOpenapiProfile.json
//   H4  roundTripValidator.js           declared in parserDescriptor.ini

const path = require('path');
const forgeFramework = require(path.join(__dirname, '..', '..', 'lib', 'forge-framework', 'forge-framework'));
const forgeDeclaration = require('./lib/hropenskillsForgeDeclaration');
const hropenskillsHooks = require('./lib/hropenskillsHooks')();

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ embedder } = {}) =>
		forgeFramework({ embedder }).injectStandardHooks({ forgeDeclaration, hooks: hropenskillsHooks });

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
