#!/usr/bin/env node
'use strict';

// test-edfiDescriptorRecordGrammar.js — a descriptor code-value record holds the four children the grammar names and nothing
// else, in BOTH walks (deep review register row R16-8; fixPlan BUILD-5a step 4). ALL PURE: throwaway snapshots under
// os.tmpdir(), no Docker, no network.
//
// Before Build 5a the forge's loader (lib/descriptorCodeValueLoader.js) and the round trip's own reader
// (lib/roundTripMetaEdCanonical.js reduceDescriptorXmlText) each read CodeValue, ShortDescription, Description and Namespace
// and ignored anything else, so a fifth child was dropped by the forge AND was no statement on the source side: invented 0,
// lost 0. The loader also took the first of a repeated child. Each walk now refuses, by name:
//   clean ............... the four children                          → both accept
//   fifthChild .......... an <EffectiveBeginDate> child              → both refuse, naming it
//   recordAttribute ..... an XML attribute on the record element     → both refuse
//   repeatedChild ....... two <ShortDescription> children            → both refuse
//
// Run: node forges/edfi/test/test-edfiDescriptorRecordGrammar.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- both Ed-Fi descriptor walks refuse a record child the grammar does not name

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

EXIT STATUS
     0 every assertion passes and the tally was reached;  1 otherwise (a dropped callback is a failure, not a pass).
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const descriptorCodeValueLoader = require(path.join(__dirname, '..', 'lib', 'descriptorCodeValueLoader'))();
const roundTripMetaEdCanonical = require(path.join(__dirname, '..', 'lib', 'roundTripMetaEdCanonical'))();

// a dropped callback must fail the suite, never exit 0 unseen (COMMON §4: "a suite must report")
let tallyReached = false;
process.on('exit', (exitCode) => {
	if (!tallyReached && exitCode === 0) {
		process.stdout.write(`${moduleName}: FAILED — the suite ended without reaching its tally (a callback never fired)\n`);
		process.exitCode = 1;
	}
});

const CORE_INPUT_NAME = 'descriptorCodeValues';
const TPDM_INPUT_NAME = 'tpdmDescriptorCodeValues';
const recordXmlOf = ({ recordOpenTag, extraChildText }) =>
	`<?xml version="1.0" encoding="UTF-8"?>\n<InterchangeDescriptors>\n` +
	`  ${recordOpenTag}<CodeValue>Bereavement</CodeValue><ShortDescription>Bereavement</ShortDescription>` +
	`<Description>Bereavement</Description><Namespace>uri://ed-fi.org/AbsenceEventCategoryDescriptor</Namespace>${extraChildText}</AbsenceEventCategoryDescriptor>\n` +
	`</InterchangeDescriptors>\n`;
const TPDM_XML_TEXT =
	`<?xml version="1.0" encoding="UTF-8"?>\n<InterchangeDescriptors>\n` +
	`  <AidTypeDescriptor><CodeValue>Grant</CodeValue><ShortDescription>Grant</ShortDescription><Description>Grant</Description>` +
	`<Namespace>uri://tpdm.ed-fi.org/AidTypeDescriptor</Namespace></AidTypeDescriptor>\n</InterchangeDescriptors>\n`;

// the case table: each variant's core-file text and the refusal both walks must give
const CASE_LIST = Object.freeze([
	{ caseName: 'clean', xmlText: recordXmlOf({ recordOpenTag: '<AbsenceEventCategoryDescriptor>', extraChildText: '' }), refusalRe: null },
	{ caseName: 'fifthChild', xmlText: recordXmlOf({ recordOpenTag: '<AbsenceEventCategoryDescriptor>', extraChildText: '<EffectiveBeginDate>2026-01-01</EffectiveBeginDate>' }), refusalRe: /EffectiveBeginDate/ },
	{ caseName: 'recordAttribute', xmlText: recordXmlOf({ recordOpenTag: '<AbsenceEventCategoryDescriptor status="retired">', extraChildText: '' }), refusalRe: /attribute/ },
	{ caseName: 'repeatedChild', xmlText: recordXmlOf({ recordOpenTag: '<AbsenceEventCategoryDescriptor>', extraChildText: '<ShortDescription>Bereavement again</ShortDescription>' }), refusalRe: /2 ShortDescription/ },
]);

// a throwaway provenanced snapshot holding one core file (the case's) and one TPDM file
const snapshotDirPathFor = ({ caseName, xmlText }) => {
	const snapshotDirPath = fs.mkdtempSync(path.join(os.tmpdir(), `edfiDescriptorGrammar-${caseName}-`));
	const relativePathList = [`${CORE_INPUT_NAME}/Descriptors.xml`, `${TPDM_INPUT_NAME}/Descriptors.xml`];
	fs.mkdirSync(path.join(snapshotDirPath, CORE_INPUT_NAME));
	fs.mkdirSync(path.join(snapshotDirPath, TPDM_INPUT_NAME));
	fs.writeFileSync(path.join(snapshotDirPath, relativePathList[0]), xmlText);
	fs.writeFileSync(path.join(snapshotDirPath, relativePathList[1]), TPDM_XML_TEXT);
	fs.writeFileSync(path.join(snapshotDirPath, 'README_PROVENANCE.md'), '# throwaway fixture snapshot (test-edfiDescriptorRecordGrammar)\n');
	const sumsText = relativePathList.map((oneRelativePath) => `${crypto.createHash('sha256').update(fs.readFileSync(path.join(snapshotDirPath, oneRelativePath))).digest('hex')}  ${oneRelativePath}`).join('\n');
	fs.writeFileSync(path.join(snapshotDirPath, 'SHA256SUMS'), `${sumsText}\n`);
	return snapshotDirPath;
};

harness.section('both walks over one descriptor record: the four named children, and nothing else');
const runNextCase = (caseIndex) => {
	if (caseIndex >= CASE_LIST.length) {
		tallyReached = true;
		harness.report();
		return;
	}
	const { caseName, xmlText, refusalRe } = CASE_LIST[caseIndex];
	descriptorCodeValueLoader.loadDescriptorCodeValues({ snapshotPath: snapshotDirPathFor({ caseName, xmlText }) }, (loaderError, loaded) => {
		roundTripMetaEdCanonical.reduceDescriptorXmlText({ xmlText, sourceFileRelativePath: `${CORE_INPUT_NAME}/Descriptors.xml` }, (readerError, reduced) => {
			if (refusalRe === null) {
				harness.ok(`${caseName}: the forge's loader accepts it`, !loaderError && loaded.census.codeValueRecordCount === 2, loaderError || `records ${loaded && loaded.census.codeValueRecordCount}`);
				harness.ok(`${caseName}: the round trip's reader accepts it`, !readerError && reduced.recordCount === 1, readerError || '');
			} else {
				harness.rejects(`${caseName}: the forge's loader refuses`, loaderError ? [loaderError] : [], refusalRe);
				harness.rejects(`${caseName}: the round trip's reader refuses`, readerError ? [readerError] : [], refusalRe);
			}
			runNextCase(caseIndex + 1);
		});
	});
};
runNextCase(0);
