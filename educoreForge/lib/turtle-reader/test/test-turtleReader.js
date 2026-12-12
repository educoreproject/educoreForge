#!/usr/bin/env node
'use strict';

// test-turtleReader.js — the shared Turtle reader (educoreOntologyForge Phase 2), step by step. Each section is one proven step
// of the build; its twins are the planted faults it was OBSERVED to catch (moduleDouble compiles the reader in memory with one
// textual mutation, so no fault is ever written into the tree).
//
// Run: node lib/turtle-reader/test/test-turtleReader.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the shared Turtle reader: its subset read, every construct outside it refused by name
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 at least one failed.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const harness = require('../../../test/testLib/harness')(moduleName);
const moduleDouble = require(path.join(__dirname, '..', '..', 'forge-framework', 'test', 'testSupport', 'moduleDouble'));

const READER_PATH = path.join(__dirname, '..', 'turtle-reader.js');
const FIXTURE_DIR_PATH = path.join(__dirname, 'fixtures');
const ONTOLOGY_FIXTURE_DIR_PATH = path.join(FIXTURE_DIR_PATH, 'ontology');
const ONTOLOGY_FILE_NAME = 'educoreOntology.ttl';
const SHAPES_FILE_NAME = 'educoreOntologyShapes.ttl';

const reader = require(READER_PATH);
const ontologyTextFor = (fileName) => fs.readFileSync(path.join(ONTOLOGY_FIXTURE_DIR_PATH, fileName), 'utf8');

// twinIsRed — compile the reader with one mutation and ask a probe whether the fault shows
const runTwinList = (twinList, probe) =>
	twinList.forEach((oneTwin) => {
		const mutatedReader = moduleDouble.loadWithMutations({ modulePath: READER_PATH, mutationList: [{ modulePath: READER_PATH, find: oneTwin.find, replace: oneTwin.replace }] });
		const redReason = probe(mutatedReader);
		harness.ok(`twin '${oneTwin.twinName}' is RED${redReason ? ` (${redReason})` : ''}`, Boolean(redReason));
	});

// =====================================================================================================================
harness.section('fixtures — the ontology copies are the text the SHA256SUMS record names');
// =====================================================================================================================
const recordedShaByFileName = {};
fs.readFileSync(path.join(ONTOLOGY_FIXTURE_DIR_PATH, 'SHA256SUMS'), 'utf8')
	.split('\n')
	.filter(Boolean)
	.forEach((oneLine) => {
		const [shaText, fileName] = oneLine.split(/\s+/);
		recordedShaByFileName[fileName] = shaText;
	});
[ONTOLOGY_FILE_NAME, SHAPES_FILE_NAME].forEach((fileName) => {
	const actualSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ONTOLOGY_FIXTURE_DIR_PATH, fileName))).digest('hex');
	harness.equal(`fixture ${fileName} matches its recorded sha256`, actualSha, recordedShaByFileName[fileName]);
});

// =====================================================================================================================
harness.section('step 1 — the copy reads the PESC TTL as the original pescldTurtleReader does; the original refuses the ontology as finding 1 says');
// =====================================================================================================================
const PESCLD_READER_PATH = path.join(__dirname, '..', '..', '..', 'forges', 'pescld', 'lib', 'pescldTurtleReader.js');
const PESCLD_TTL_PATH = path.join(__dirname, '..', '..', '..', 'forges', 'pescld', 'assets', 'standardSourceData', '01', 'JsonldCollegeTranscriptShacl.ttl');
const stepOneProbe = (candidateReader) => {
	const pescldReader = require(PESCLD_READER_PATH);
	const pescldTurtleText = fs.readFileSync(PESCLD_TTL_PATH, 'utf8');
	const originalResult = pescldReader.readTurtleText({ turtleText: pescldTurtleText, sourceFileName: 'JsonldCollegeTranscriptShacl.ttl' });
	const copyResult = candidateReader.readTurtleText({ turtleText: pescldTurtleText, sourceFileName: 'JsonldCollegeTranscriptShacl.ttl' });
	// finding 1 is reproduced on the ORIGINAL (read-only): the reason this library exists
	const ontologyResult = pescldReader.readTurtleText({ turtleText: ontologyTextFor(ONTOLOGY_FILE_NAME), sourceFileName: ONTOLOGY_FILE_NAME });
	const shapesResult = pescldReader.readTurtleText({ turtleText: ontologyTextFor(SHAPES_FILE_NAME), sourceFileName: SHAPES_FILE_NAME });
	return { originalResult, copyResult, ontologyResult, shapesResult };
};
// stepOneFaultFor — '' when the step-1 claims hold, else what broke
const stepOneFaultFor = ({ originalResult, copyResult, ontologyResult, shapesResult }) => {
	if (originalResult.refusalText !== undefined || copyResult.refusalText !== undefined) {
		return `the PESC TTL was refused: ${originalResult.refusalText || copyResult.refusalText}`;
	}
	if (JSON.stringify(originalResult) !== JSON.stringify(copyResult)) {
		return 'the copy reads the PESC TTL differently from the original';
	}
	if (!/line 50: a statement subject is not an IRI reference/.test(ontologyResult.refusalText || '')) {
		return `ontology not refused at line 50: ${ontologyResult.refusalText}`;
	}
	// MEASURED 43, not the work order's 42: the shapes text the fixture holds (sha 3ec00d98) is not the text finding 1 was read
	// from; line 43 is the same construct (edc:PrefixEdc, a prefixed-name subject). Reported, not adjusted.
	if (!/line 43: a statement subject is not an IRI reference/.test(shapesResult.refusalText || '')) {
		return `shapes not refused at line 43: ${shapesResult.refusalText}`;
	}
	return '';
};
const stepOneRun = stepOneProbe(reader);
harness.equal('the copy reads the PESC SHACL TTL exactly as the original does; the original refuses the two ontology files at lines 50 and 43 (finding 1 says 42; see the comment above)', stepOneFaultFor(stepOneRun), '');
harness.ok(`the PESC TTL yields subjects (${(stepOneRun.copyResult.subjectList || []).length})`, (stepOneRun.copyResult.subjectList || []).length > 0);
runTwinList(
	[
		{ twinName: 'languageTagKeepsItsAt', find: 'languageTag: languageMatch[0].slice(1)', replace: 'languageTag: languageMatch[0]' },
	],
	(mutatedReader) => stepOneFaultFor(stepOneProbe(mutatedReader)),
);

// =====================================================================================================================
harness.section('step 2 — a statement subject may be a prefixed name');
// =====================================================================================================================
const fixtureTextFor = (relativePath) => fs.readFileSync(path.join(FIXTURE_DIR_PATH, relativePath), 'utf8');
// stepTwoFaultFor — '' when both ontology files read through and the small fixture yields its two subjects
const stepTwoFaultFor = (candidateReader) => {
	const unreadList = [ONTOLOGY_FILE_NAME, SHAPES_FILE_NAME]
		.map((fileName) => candidateReader.readTurtleText({ turtleText: ontologyTextFor(fileName), sourceFileName: fileName }).refusalText)
		.filter((refusalText) => refusalText !== undefined);
	if (unreadList.length) {
		return unreadList[0];
	}
	const fixtureResult = candidateReader.readTurtleText({ turtleText: fixtureTextFor('subset/prefixedNameSubject.ttl'), sourceFileName: 'prefixedNameSubject.ttl' });
	if (fixtureResult.refusalText !== undefined) {
		return fixtureResult.refusalText;
	}
	const subjectTextList = fixtureResult.subjectList.map((oneSubject) => oneSubject.subjectName || oneSubject.subjectIri);
	return subjectTextList.join(' ') === 'ex:Thing https://example.org/ns/Other' ? '' : `subjects read as ${subjectTextList.join(' ')}`;
};
harness.equal('both ontology files read with no refusal, and a prefixed-name subject is read beside an IRI subject', stepTwoFaultFor(reader), '');
harness.match(
	'a blank-node-label subject is still refused by name',
	reader.readTurtleText({ turtleText: fixtureTextFor('refusal/blankNodeLabelSubject.ttl'), sourceFileName: 'blankNodeLabelSubject.ttl' }).refusalText,
	/line 3: a statement subject is neither an IRI reference nor a prefixed name/,
);
runTwinList([{ twinName: 'prefixedNameSubjectRefused', find: "const subjectTerm = isAt('<') ? readIri() : readPrefixedName();", replace: "const subjectTerm = isAt('<') ? readIri() : fail('a statement subject is not an IRI reference');" }], stepTwoFaultFor);

harness.report();
