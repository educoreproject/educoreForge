#!/usr/bin/env node
'use strict';

// test-educoredmeontologyForge.js — the EDUcoreDmeOntology forge bundle (educoreOntologyForge Phase 3, COY_ETCHING 2026-12-12),
// Docker-free. One section per proven step; each step's planted fault and the run that caught it are in PHASE3-report.md.
//
// Every expected role count is READ from test/independentCount/independentRoleCounts.json, which rdflib derived from the Turtle and
// which was committed before any forge code existed (commit 5884f141). Nothing here was read back from forge output.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the EDUcoreDmeOntology forge: snapshot, vocabulary, identity, loader and version rules, walk, refusals, round trip
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 every expectation PASS;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();

const BUNDLE_DIR = path.join(__dirname, '..');
const TREE_ROOT = path.join(BUNDLE_DIR, '..', '..');
const SNAPSHOT_DIR = path.join(BUNDLE_DIR, 'assets', 'standardSourceData', '01');
const ONTOLOGY_FILE_NAME = 'educoreOntology.ttl';
const SHAPES_FILE_NAME = 'educoreOntologyShapes.ttl';
// the text the reader was proven on (lib/turtle-reader/test/fixtures/ontology/SHA256SUMS; brief, "Snapshot 01")
const PROVEN_SHA256_BY_FILE_NAME = Object.freeze({
	[ONTOLOGY_FILE_NAME]: '30d8f8df060a72ba7e3010b6f9d3ba86afc18884fa30baaebceab68a2c5a472a',
	[SHAPES_FILE_NAME]: '3ec00d988e4610b52ca94c5ffe46e694552c63b9235a13022d61f2d0f9da7bc2',
});
const READER_FIXTURE_SUMS_PATH = path.join(TREE_ROOT, 'lib', 'turtle-reader', 'test', 'fixtures', 'ontology', 'SHA256SUMS');

const temporaryDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'test-educoredmeontologyForge-'));
const sha256Of = (filePath) => (fs.existsSync(filePath) ? crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex') : 'absent');

const taskList = new taskListPlus();

// ---------------------------------------------------------------------------------------------------------------------------
// step 1 — snapshot 01 is the text the reader was proven on, and SHA256SUMS lists every file
// ---------------------------------------------------------------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('step 1 — snapshot 01: the two Turtle files, byte for byte the text the reader was proven on');
	Object.keys(PROVEN_SHA256_BY_FILE_NAME).forEach((fileName) => {
		harness.equal(`s1_snapshot ${fileName} is the proven text`, sha256Of(path.join(SNAPSHOT_DIR, fileName)), PROVEN_SHA256_BY_FILE_NAME[fileName]);
	});
	const readerSumsText = fs.existsSync(READER_FIXTURE_SUMS_PATH) ? fs.readFileSync(READER_FIXTURE_SUMS_PATH, 'utf8') : '';
	Object.keys(PROVEN_SHA256_BY_FILE_NAME).forEach((fileName) => {
		harness.ok(`s1_snapshot ${fileName}: the reader's own fixture record names the same sha256`, readerSumsText.split('\n').indexOf(`${PROVEN_SHA256_BY_FILE_NAME[fileName]}  ${fileName}`) !== -1, readerSumsText.slice(0, 300));
	});
	const sumsPath = path.join(SNAPSHOT_DIR, 'SHA256SUMS');
	const sumsLineList = fs.existsSync(sumsPath) ? fs.readFileSync(sumsPath, 'utf8').split('\n').filter((oneLine) => oneLine !== '') : [];
	const listedNameList = sumsLineList.map((oneLine) => oneLine.replace(/^[0-9a-f]{64}  /, ''));
	harness.equal('s1_snapshot SHA256SUMS lists the two Turtle files and the provenance record', JSON.stringify(listedNameList.slice().sort()), JSON.stringify([ONTOLOGY_FILE_NAME, SHAPES_FILE_NAME, 'standardSourceLocation'].sort()));
	const staleLineList = sumsLineList.filter((oneLine) => oneLine.slice(0, 64) !== sha256Of(path.join(SNAPSHOT_DIR, oneLine.slice(66))));
	harness.ok('s1_snapshot every SHA256SUMS line matches its file', sumsLineList.length > 0 && staleLineList.length === 0, staleLineList.join('; '));
	next('', args);
});

// ---------------------------------------------------------------------------------------------------------------------------
// step 2 — the two vocabulary members: the kind is the ontology's OWN notation for an ontology standard (read from the snapshot
// through the shared reader), and the family is the standard name
// ---------------------------------------------------------------------------------------------------------------------------
const ONTOLOGY_STANDARD_KIND_IRI = 'https://w3id.org/EDUcore/ontologyStandard';
const SKOS_NOTATION_IRI = 'http://www.w3.org/2004/02/skos/core#notation';
const STANDARD_SOURCE = 'EDUcoreDmeOntology';
taskList.push((args, next) => {
	harness.section('step 2 — vocabulary: STANDARD_KIND ontology and STANDARD_FAMILY EDUcoreDmeOntology');
	const vocabulary = require(path.join(TREE_ROOT, 'lib', 'vocabulary', 'vocabulary'));
	const turtleReader = require(path.join(TREE_ROOT, 'lib', 'turtle-reader', 'turtle-reader'));
	const readResult = turtleReader.readTurtleText({ turtleText: fs.readFileSync(path.join(SNAPSHOT_DIR, ONTOLOGY_FILE_NAME), 'utf8'), sourceFileName: ONTOLOGY_FILE_NAME });
	const notationList = (readResult.tripleList || [])
		.filter((oneTriple) => oneTriple.subjectTerm.iri === ONTOLOGY_STANDARD_KIND_IRI && oneTriple.predicateIri === SKOS_NOTATION_IRI)
		.map((oneTriple) => oneTriple.objectTerm.lexicalForm);
	harness.equal('s2_vocabulary the snapshot states one notation for edc:ontologyStandard', JSON.stringify(notationList), JSON.stringify(['ontology']));
	harness.equal('s2_vocabulary STANDARD_KIND.ONTOLOGY is that notation', vocabulary.STANDARD_KIND.ONTOLOGY, notationList[0]);
	harness.ok('s2_vocabulary STANDARD_KIND_LIST admits it', vocabulary.STANDARD_KIND_LIST.indexOf(notationList[0]) !== -1, JSON.stringify(vocabulary.STANDARD_KIND_LIST));
	harness.equal('s2_vocabulary STANDARD_FAMILY.EDUCOREDMEONTOLOGY is the standard name', vocabulary.STANDARD_FAMILY.EDUCOREDMEONTOLOGY, STANDARD_SOURCE);
	harness.ok('s2_vocabulary STANDARD_FAMILY_LIST admits it', vocabulary.STANDARD_FAMILY_LIST.indexOf(STANDARD_SOURCE) !== -1, JSON.stringify(vocabulary.STANDARD_FAMILY_LIST));
	next('', args);
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(temporaryDirPath, { recursive: true, force: true });
	harness.report();
});
