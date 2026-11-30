'use strict';

// roundTripValidator.js — the SCD forge bundle's round-trip validator on the Forge Framework HARNESS (odite P1; SPEC-forgeFramework-v1.md
// §6.6). The harness is required DIRECTLY here, never by the entry module or a hook (FR15). Exports the APPLIED stage:
// { validate, validateWithReader }. The pair (lib/scdRoundTripPair.js) restates every cell of the tables the forge reads.

const path = require('path');
const roundTripHarness = require(path.join(__dirname, '..', '..', 'lib', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();
const forgeDeclaration = require('./lib/scdForgeDeclaration'); // the SAME declaration object as forgeScd.js
const scdRoundTripPair = require('./lib/scdRoundTripPair')({ ruleModulePath: 'forges/scd/lib/scdRoundTripPair.js' });

module.exports = roundTripHarness.validatorFrom({
	forgeDeclaration,
	...scdRoundTripPair,
	verdictVersion: 'scdRoundTripVerdict-1',
});
