#!/usr/bin/env node
'use strict';

// test-promptScanIdentifierForms.js — F-9 (Build 4, guardFixes): which identifier FORMS the in-run prompt scan refuses, measured
// on the real CEDS and CTDL hub declarations and the real committed CEDS id list, through promptIdentifierScan's own compileScan and
// scanSurfaces. Pure: no graph, no judge, no network.
//
//   (a) controls that refuse before and after Build 4: a listed bare id standing alone, a P id and a C id standing alone, a P id
//       inside a CEDS term IRI or a ceds: CURIE, a CTDL CURIE;
//   (b) forms that slipped through before Build 4 and must refuse: lower-case p/c ids, an Option Value id (NI… and OV…), an Option
//       Set id (OS…), a bare id of a forged Class the hand-kept list missed (200386, Employer), an upper-case CTDL CURIE;
//   (c) glued strings that refused before Build 4 and must not: a P id inside a longer token names nothing (R14-B8);
//   (d) list entries are matched as whole alphanumeric tokens, whatever their case, and a list entry that is not one is refused by name.
//
// Run: node lib/bridge-framework/test/test-promptScanIdentifierForms.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- F-9: the identifier forms the prompt scan refuses

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

EXIT STATUS
     0 every conjunct PASS and the tally was reached;  1 otherwise.
`;
const path = require('path');
require(path.join(__dirname, '..', '..', '..', 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(__dirname, '..', '..', '..', 'test', 'testLib', 'harness'))(moduleName);

const scanLib = require('../promptIdentifierScan');

const TREE_ROOT = path.join(__dirname, '..', '..', '..');
const FORGES_DIR_PATH = path.join(TREE_ROOT, 'forges');
const EXPECTED_CONJUNCT_COUNT = 26;

let conjunctCount = 0;
process.on('exit', () => {
	if (conjunctCount !== EXPECTED_CONJUNCT_COUNT) {
		process.stdout.write(`${moduleName}: FAILED — ${conjunctCount} of ${EXPECTED_CONJUNCT_COUNT} conjuncts ran (a step never reached its check)\n`);
		process.exitCode = 1;
	}
});
const counted = (checkFunction) => (...argumentList) => {
	conjunctCount += 1;
	return checkFunction(...argumentList);
};
const equal = counted(harness.equal);
const ok = counted(harness.ok);

const compiledScanOfHub = (hubToken) => {
	const { hubBridging } = require(path.join(FORGES_DIR_PATH, hubToken, 'lib', `${hubToken}HubBridging.js`));
	const scanDeclaration = hubBridging.promptIdentifierScan;
	const identifierList = scanDeclaration.identifierListPath === null ? null : scanLib.readIdentifierList({ filePath: scanLib.identifierListFilePathFor({ identifierListPath: scanDeclaration.identifierListPath, forgesDirPath: FORGES_DIR_PATH, standardKey: hubToken }) });
	return scanLib.compileScan({ scanDeclaration, identifierList }).compiledScan;
};
const cedsScan = compiledScanOfHub('ceds');
const ctdlScan = compiledScanOfHub('ctdl');

// hitTextOf — what the scan reports for one user prompt: '' when nothing is refused, else "<patternName>:<matchedText>"
const hitTextOf = (compiledScan, promptText) => {
	const { hit } = scanLib.scanSurfaces({ compiledScan, surfaceTextByName: { userPrompt: promptText } });
	return hit === null ? '' : `${hit.patternName}:${hit.matchedText}`;
};

harness.section('(a) controls: refused before Build 4 and after');
equal('a listed bare id standing alone (the SIF "global CEDS Id 000102" description)', hitTextOf(cedsScan, 'This element corresponds to the global CEDS Id 000102 in CEDS.'), 'identifierList:000102');
equal('a P id standing alone', hitTextOf(cedsScan, 'see P000505 for the address'), 'cedsPropertyId:P000505');
equal('a C id standing alone', hitTextOf(cedsScan, 'Domain(s): C200245'), 'cedsClassId:C200245');
equal('a P id at the end of a CEDS term IRI', hitTextOf(cedsScan, 'https://w3id.org/CEDStandards/terms/P000040'), 'cedsPropertyId:P000040');
equal('a P id in a ceds: CURIE', hitTextOf(cedsScan, 'equivalent to ceds:P000040'), 'cedsPropertyId:P000040');
equal('a P id followed by an underscore (the underscore is a boundary)', hitTextOf(cedsScan, 'field P000040_city'), 'cedsPropertyId:P000040');
equal('a CTDL CURIE', hitTextOf(ctdlScan, 'the term ceterms:Credential applies'), 'ctdlTermCurie:ceterms:Credential');
equal('a clean prompt is not refused (CEDS)', hitTextOf(cedsScan, 'The city of the address. CEDS candidate 3 of 40; 2026 enrolment, grade 12.'), '');
equal('a clean prompt is not refused (CTDL)', hitTextOf(ctdlScan, 'The credential awarded on completion: ceterms is a word here, not a CURIE.'), '');

harness.section('(b) forms that slipped through before Build 4 and must refuse');
equal('a lower-case p id', hitTextOf(cedsScan, 'see p000505 for the address'), 'cedsPropertyId:p000505');
equal('a lower-case c id', hitTextOf(cedsScan, 'domain c200245'), 'cedsClassId:c200245');
ok('an Option Value id in its term-IRI form (NI…, a forged CEDS 14 Option Value)', /^identifierList:NI000361113285$/.test(hitTextOf(cedsScan, 'code NI000361113285 means less than one year')), hitTextOf(cedsScan, 'code NI000361113285 means less than one year') || 'not refused');
ok('the same Option Value id in lower case', /^identifierList:ni000361113285$/.test(hitTextOf(cedsScan, 'code ni000361113285')), hitTextOf(cedsScan, 'code ni000361113285') || 'not refused');
ok('an Option Value id in its cedsId form (OV…)', /^identifierList:OV000361113285$/.test(hitTextOf(cedsScan, 'value OV000361113285')), hitTextOf(cedsScan, 'value OV000361113285') || 'not refused');
ok('an Option Set id (OS…)', /^identifierList:OS002016$/.test(hitTextOf(cedsScan, 'option set OS002016')), hitTextOf(cedsScan, 'option set OS002016') || 'not refused');
ok('a bare id of a forged Class the hand-kept list missed (200386, Employer)', /^identifierList:200386$/.test(hitTextOf(cedsScan, 'see CEDS 200386')), hitTextOf(cedsScan, 'see CEDS 200386') || 'not refused');
ok('a bare Option Value number standing alone', /^identifierList:000361113285$/.test(hitTextOf(cedsScan, 'code 000361113285')), hitTextOf(cedsScan, 'code 000361113285') || 'not refused');
equal('an upper-case CTDL CURIE', hitTextOf(ctdlScan, 'the term CETERMS:Credential applies'), 'ctdlTermCurie:CETERMS:Credential');

harness.section('(c) glued strings: a hub id inside a longer token names nothing (R14-B8)');
equal('a P id with a letter on each side', hitTextOf(cedsScan, 'token XP000505Y here'), '');
equal('a P id followed by a seventh digit', hitTextOf(cedsScan, 'serial P0005051'), '');
equal('a C id preceded by a letter', hitTextOf(cedsScan, 'OC200245 is a part number'), '');
equal('a listed bare id glued to letters (already not refused; still not)', hitTextOf(cedsScan, 'abc000102def'), '');

harness.section('(d) the list is matched as whole tokens, any case; a list entry that is not one token is refused by name');
const toyDeclaration = { identifierPatternList: [], identifierListPath: 'toy.json' };
const toyScan = scanLib.compileScan({ scanDeclaration: toyDeclaration, identifierList: ['AbC123', '004242'] }).compiledScan;
equal('a mixed-case list entry matches its upper-case spelling', hitTextOf(toyScan, 'see ABC123.'), 'identifierList:ABC123');
equal('a list entry matches inside punctuation', hitTextOf(toyScan, '(004242)'), 'identifierList:004242');
equal('a list entry does not match inside a longer token', hitTextOf(toyScan, 'x004242 004242x 0042420'), '');
let compileRefusalText = '';
const refusedCompile = (() => {
	const scanArgument = { scanDeclaration: toyDeclaration, identifierList: ['ceds:P000505'] };
	const outcome = scanLib.compileScanOrRefusal === undefined ? {} : scanLib.compileScanOrRefusal(scanArgument);
	compileRefusalText = outcome.error ? outcome.error.message : '';
	return outcome;
})();
ok('a list entry with a non-alphanumeric character is refused by name', Boolean(refusedCompile.error) && /identifier list entry "ceds:P000505" is not one alphanumeric token/.test(compileRefusalText), compileRefusalText || 'not refused');

harness.report();
