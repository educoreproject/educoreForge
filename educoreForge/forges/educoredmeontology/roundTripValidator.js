'use strict';

// roundTripValidator.js — the EDUcoreDmeOntology forge's round-trip validator on the Forge Framework HARNESS (educoreOntologyForge
// Phase 3; SPEC-forgeFramework-v1.md §6.6). The harness is required DIRECTLY here, never by the entry module or a hook (FR15). Exports the
// APPLIED stage: { validate, validateWithReader }. The pair (lib/educoredmeontologyRoundTripPair.js) restates every triple of both files.

const path = require('path');
const roundTripHarness = require(path.join(__dirname, '..', '..', 'lib', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();
const forgeDeclaration = require('./lib/educoredmeontologyForgeDeclaration'); // the SAME declaration object as forgeEducoredmeontology.js
const educoredmeontologyRoundTripPair = require('./lib/educoredmeontologyRoundTripPair')({ ruleModulePath: 'forges/educoredmeontology/lib/educoredmeontologyRoundTripPair.js' });

module.exports = roundTripHarness.validatorFrom({
	forgeDeclaration,
	...educoredmeontologyRoundTripPair,
	verdictVersion: 'educoredmeontologyRoundTripVerdict-1',
});
