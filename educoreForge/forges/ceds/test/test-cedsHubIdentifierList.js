#!/usr/bin/env node
'use strict';

// test-cedsHubIdentifierList.js — F-9 (guardFixes Build 4): the CEDS prompt-scan identifier list is the forged graph's, and every
// copy a composed plugin reads is the same bytes. Forges CEDS in memory from the pinned snapshot (vectorize false: no Docker, no
// embedding, no store), derives the list (lib/cedsHubIdentifierDerivation.js through lib/cedsHubIdentifierListSource.js) and:
//
//   (a) refuses when the committed hub list and the derived one differ, naming what is missing and what is extra;
//   (b) refuses when any composed CEDS plugin's list file (the ten 'fromHubWithLegacyListPath' private copies, SIF's among them)
//       is not byte-equal to the hub's;
//   (c) the derivation is live, not a copy of the file: a node of a role CEDS does not have today, carrying the declared source id
//       field, joins the list with its digit run; a node without the field adds nothing; the remodel table's retired ids join;
//   (d) the derivation refuses by name an id that is not one alphanumeric token, an empty node list, and an absent remodel table.
//
// When (a) or (b) is red because the forge changed: node forges/ceds/tools/writeCedsHubIdentifierList.js -write, then review the diff.
//
// Run: node forges/ceds/test/test-cedsHubIdentifierList.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- F-9: the CEDS prompt-scan identifier list is derived from the forged graph

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

EXIT STATUS
     0 every conjunct PASS and the tally was reached;  1 otherwise.
`;
const path = require('path');
require(path.join(__dirname, '..', '..', '..', 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(__dirname, '..', '..', '..', 'test', 'testLib', 'harness'))(moduleName);

const fs = require('fs');
const crypto = require('crypto');

const TREE_ROOT_PATH = path.join(__dirname, '..', '..', '..');
const derivationLib = require(path.join(__dirname, '..', 'lib', 'cedsHubIdentifierDerivation'));
const listSourceLib = require(path.join(__dirname, '..', 'lib', 'cedsHubIdentifierListSource'));
const forgerFactory = require(path.join(TREE_ROOT_PATH, 'apps', 'graph-builder', 'apps', 'forger', 'forger'));
const forger = typeof forgerFactory === 'function' ? forgerFactory() : forgerFactory;

const EXPECTED_CONJUNCT_COUNT = 13;
// the composed CEDS plugins that read a private copy of the hub list, by name (test-hubBridging's current generation)
const SIF_CEDS_PLUGIN_NAME = 'sif260928CedsDerivedPlugin';
const EXPECTED_PRIVATE_COPY_COUNT = 10;

let conjunctCount = 0;
let tallyReached = false;
process.on('exit', () => {
	if (!tallyReached || conjunctCount !== EXPECTED_CONJUNCT_COUNT) {
		process.stdout.write(`${moduleName}: FAILED — ${conjunctCount} of ${EXPECTED_CONJUNCT_COUNT} conjuncts ran, tally ${tallyReached ? 'reached' : 'NOT reached'} (a callback never fired)\n`);
		process.exitCode = 1;
	}
});
const counted = (checkFunction) => (...argumentList) => {
	conjunctCount += 1;
	return checkFunction(...argumentList);
};
const equal = counted(harness.equal);
const ok = counted(harness.ok);
const sha256OfFile = (filePath) => crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
const listedSample = (list) => (list.length === 0 ? 'none' : `${list.length}: ${list.slice(0, 12).join(' ')}${list.length > 12 ? ' …' : ''}`);

harness.section('(c) the derivation is live: a role CEDS does not have today joins the list');
const toyNodeList = [
	{ stableId: 'https://w3id.org/CEDStandards/terms/P000505', properties: { cedsId: ['P000505'] } },
	{ stableId: 'https://w3id.org/CEDStandards/hub/qualified/QC000777', properties: { cedsId: ['QC000777'] } },
	{ stableId: 'https://w3id.org/CEDStandards/terms/NI000111222333', properties: { cedsId: ['OV000111222333'] } },
	{ stableId: 'https://w3id.org/CEDStandards/terms/textFormat', properties: { cedsId: ['VTtextFormat'] } },
	{ stableId: 'https://w3id.org/CEDStandards/terms/C200410#editHistory/0', properties: { ownerCedsId: ['C200410'] } },
];
const toyDerived = derivationLib.deriveIdentifierListOrRefusal({ forgedNodeList: toyNodeList, sourceIdFieldName: 'cedsId', remodelTableByHubVersion: { 'CEDS@14.0.0.0': { P001070: {} } } });
equal('a future role carrying cedsId joins with its digit run; a stableId segment unlike the cedsId (NI… beside OV…) joins too; a vocabulary word and a node without cedsId add nothing; a retired remodel id joins', JSON.stringify(toyDerived.identifierList), JSON.stringify(['000111222333', '000505', '000777', '001070', 'NI000111222333', 'OV000111222333', 'P000505', 'P001070', 'QC000777', 'VTtextFormat']));

harness.section('(d) the derivation refuses by name');
ok('an id that is not one alphanumeric token', /REFUSED — cedsId of x is "ceds:P1", not one alphanumeric token/.test(String(derivationLib.deriveIdentifierListOrRefusal({ forgedNodeList: [{ stableId: 'x', properties: { cedsId: ['ceds:P1'] } }], sourceIdFieldName: 'cedsId', remodelTableByHubVersion: {} }).error)), 'not refused');
ok('an empty node list', /REFUSED — forgedNodeList must be the forged CEDS node list \(got an empty list\)/.test(String(derivationLib.deriveIdentifierListOrRefusal({ forgedNodeList: [], sourceIdFieldName: 'cedsId', remodelTableByHubVersion: {} }).error)), 'not refused');
ok('an absent remodel table', /REFUSED — remodelTableByHubVersion must be/.test(String(derivationLib.deriveIdentifierListOrRefusal({ forgedNodeList: toyNodeList, sourceIdFieldName: 'cedsId', remodelTableByHubVersion: undefined }).error)), 'not refused');
ok('an absent source id field name', /REFUSED — sourceIdFieldName must be/.test(String(derivationLib.deriveIdentifierListOrRefusal({ forgedNodeList: toyNodeList, sourceIdFieldName: '', remodelTableByHubVersion: {} }).error)), 'not refused');

harness.section('(a) the committed hub list is the forged graph\'s');
listSourceLib.deriveFromForge({ forger }, (deriveError, derived) => {
	equal('the in-memory CEDS forge and the derivation succeed', deriveError, '');
	if (deriveError) {
		harness.note('derivation failed; (a) and (b) cannot be measured');
		tallyReached = true;
		harness.report();
		return;
	}
	harness.note(`forged ${derived.forgedNodeCount} node(s); derived ${derived.identifierList.length} identifier form(s)`);
	const committedEntryList = listSourceLib.committedListFilePathList();
	const hubListEntry = committedEntryList[0];
	const committedIdentifierList = JSON.parse(fs.readFileSync(hubListEntry.filePath, 'utf8'));
	const { missingList, extraList } = derivationLib.compareIdentifierList({ committedIdentifierList, derivedIdentifierList: derived.identifierList });
	ok('no derived identifier is missing from the committed list', missingList.length === 0, `missing ${listedSample(missingList)}`);
	ok('the committed list holds no identifier the derivation does not', extraList.length === 0, `extra ${listedSample(extraList)}`);
	equal('the committed list is in derived order (sorted, distinct)', JSON.stringify(committedIdentifierList) === JSON.stringify(derived.identifierList), true);
	ok('the forged Option Value, Option Set and Class forms are on the list (NI…, OV…, OS…, 200386)', ['NI000361113285', 'OV000361113285', 'OS002016', '200386'].every((oneIdentifier) => committedIdentifierList.indexOf(oneIdentifier) !== -1), 'one or more absent');

	harness.section('(b) every composed CEDS plugin\'s list file is the hub list, byte for byte');
	const privateCopyList = committedEntryList.slice(1);
	equal('the private copies are the named count', privateCopyList.length, EXPECTED_PRIVATE_COPY_COUNT);
	ok(`SIF's CEDS pair is among them (${SIF_CEDS_PLUGIN_NAME})`, privateCopyList.some((oneEntry) => oneEntry.ownerName === SIF_CEDS_PLUGIN_NAME), privateCopyList.map((oneEntry) => oneEntry.ownerName).join(', '));
	const hubListSha256 = sha256OfFile(hubListEntry.filePath);
	const differingCopyList = privateCopyList.filter((oneEntry) => sha256OfFile(oneEntry.filePath) !== hubListSha256).map((oneEntry) => `${oneEntry.ownerName} (${path.relative(TREE_ROOT_PATH, oneEntry.filePath)})`);
	ok('every private copy is byte-equal to the hub list', differingCopyList.length === 0, `differ: ${differingCopyList.join(', ')}`);
	tallyReached = true;
	harness.report();
});
