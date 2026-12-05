'use strict';

// roundTripValidator.js — the SCD 2022 edition forge's round-trip validator on the Forge Framework HARNESS (odite P1c;
// SPEC-forgeFramework-v1.md §6.6). The harness is required DIRECTLY here, never by the entry module or a hook (FR15). Exports the
// APPLIED stage: { validate, validateWithReader }. The pair (lib/scd2022RoundTripPair.js) restates every cell of the tables the forge reads.

const path = require('path');
const roundTripHarness = require(path.join(__dirname, '..', '..', 'lib', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();
const forgeDeclaration = require('./lib/scd2022ForgeDeclaration'); // the SAME declaration object as forgeScd2022.js
const scd2022RoundTripPair = require('./lib/scd2022RoundTripPair')({ ruleModulePath: 'forges/scd2022/lib/scd2022RoundTripPair.js' });

module.exports = roundTripHarness.validatorFrom({
	forgeDeclaration,
	...scd2022RoundTripPair,
	verdictVersion: 'scd2022RoundTripVerdict-1',
});
