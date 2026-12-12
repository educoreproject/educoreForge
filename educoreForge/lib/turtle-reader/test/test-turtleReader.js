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
harness.section('step 1 — the copy of pescldTurtleReader reads what the original reads, and refuses the ontology as finding 1 says');
// =====================================================================================================================
const PESCLD_READER_PATH = path.join(__dirname, '..', '..', '..', 'forges', 'pescld', 'lib', 'pescldTurtleReader.js');
const PESCLD_TTL_PATH = path.join(__dirname, '..', '..', '..', 'forges', 'pescld', 'assets', 'standardSourceData', '01', 'JsonldCollegeTranscriptShacl.ttl');
const stepOneProbe = (candidateReader) => {
	const pescldReader = require(PESCLD_READER_PATH);
	const pescldTurtleText = fs.readFileSync(PESCLD_TTL_PATH, 'utf8');
	const originalResult = pescldReader.readTurtleText({ turtleText: pescldTurtleText, sourceFileName: 'JsonldCollegeTranscriptShacl.ttl' });
	const copyResult = candidateReader.readTurtleText({ turtleText: pescldTurtleText, sourceFileName: 'JsonldCollegeTranscriptShacl.ttl' });
	const ontologyResult = candidateReader.readTurtleText({ turtleText: ontologyTextFor(ONTOLOGY_FILE_NAME), sourceFileName: ONTOLOGY_FILE_NAME });
	const shapesResult = candidateReader.readTurtleText({ turtleText: ontologyTextFor(SHAPES_FILE_NAME), sourceFileName: SHAPES_FILE_NAME });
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
harness.equal('the copy reads the PESC SHACL TTL exactly as the original does, and refuses the two ontology files at lines 50 and 43 (finding 1 says 42; see the comment above)', stepOneFaultFor(stepOneRun), '');
harness.ok(`the PESC TTL yields subjects (${(stepOneRun.copyResult.subjectList || []).length})`, (stepOneRun.copyResult.subjectList || []).length > 0);
runTwinList(
	[
		{ twinName: 'languageTagKeepsItsAt', find: 'languageTag: languageMatch[0].slice(1)', replace: 'languageTag: languageMatch[0]' },
		{ twinName: 'subjectGuardMovedOffIri', find: "if (!isAt('<')) {\n\t\t\tfail('a statement subject", replace: "if (!isAt('<') && !isAt('edc:')) {\n\t\t\tfail('a statement subject" },
	],
	(mutatedReader) => stepOneFaultFor(stepOneProbe(mutatedReader)),
);

harness.report();
