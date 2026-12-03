'use strict';

// roundTripValidator.js — the DCMI Metadata Terms forge's round-trip validator on the Forge Framework HARNESS (odite P1b;
// SPEC-forgeFramework-v1.md §6.6). The harness is required DIRECTLY here, never by the entry module or a hook (FR15). Exports the
// APPLIED stage: { validate, validateWithReader }. The pair (lib/dctermsRoundTripPair.js) restates every triple of the source.

const path = require('path');
const roundTripHarness = require(path.join(__dirname, '..', '..', 'lib', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();
const forgeDeclaration = require('./lib/dctermsForgeDeclaration'); // the SAME declaration object as forgeDcterms.js
const dctermsRoundTripPair = require('./lib/dctermsRoundTripPair')({ ruleModulePath: 'forges/dcterms/lib/dctermsRoundTripPair.js' });

module.exports = roundTripHarness.validatorFrom({
	forgeDeclaration,
	...dctermsRoundTripPair,
	verdictVersion: 'dctermsRoundTripVerdict-1',
});
