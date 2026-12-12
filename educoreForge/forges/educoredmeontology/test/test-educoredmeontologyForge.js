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

// ---------------------------------------------------------------------------------------------------------------------------
// step 3 — identity: the CURIE as written (D5), refused when no prefix or two prefixes cover it; the naming rule (4.4) read from the
// address scheme at run time
// ---------------------------------------------------------------------------------------------------------------------------
const EDC_NAMESPACE_IRI = 'https://w3id.org/EDUcore/';
taskList.push((args, next) => {
	harness.section('step 3 — identity: CURIE stableIds and the naming rule');
	const identity = require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologyIdentity'));
	const iriByPrefix = { edc: EDC_NAMESPACE_IRI, skos: 'http://www.w3.org/2004/02/skos/core#' };
	harness.equal('s3_identity edc:Meaning is written as its CURIE', JSON.stringify(identity.curieOf({ termIri: `${EDC_NAMESPACE_IRI}Meaning`, iriByPrefix })), JSON.stringify({ stableId: 'edc:Meaning', prefixName: 'edc', localName: 'Meaning' }));
	harness.equal('s3_identity a borrowed term keeps its own prefix', identity.curieOf({ termIri: 'http://www.w3.org/2004/02/skos/core#Concept', iriByPrefix }).stableId, 'skos:Concept');
	harness.equal('s3_identity the shapes document header is edc:ontology/shapes', identity.curieOf({ termIri: `${EDC_NAMESPACE_IRI}ontology/shapes`, iriByPrefix }).stableId, 'edc:ontology/shapes');
	harness.match('s3_identity REFUSED: an IRI no declared prefix covers', identity.curieOf({ termIri: 'https://example.org/x', iriByPrefix }).problemText || '', /no prefix the snapshot declares/);
	harness.match('s3_identity REFUSED: an IRI two declared prefixes cover', identity.curieOf({ termIri: `${EDC_NAMESPACE_IRI}a/b`, iriByPrefix: { ...iriByPrefix, edca: `${EDC_NAMESPACE_IRI}a/` } }).problemText || '', /2 declared prefixes/);
	harness.match('s3_identity REFUSED: a prefix named http', identity.curieOf({ termIri: 'https://e.org/n#x', iriByPrefix: { http: 'https://e.org/n#' } }).problemText || '', /never starts with http/);
	harness.match('s3_identity REFUSED: a local name outside the pattern', identity.curieOf({ termIri: `${EDC_NAMESPACE_IRI}9lives`, iriByPrefix }).problemText || '', /outside/);
	const stableIdRegExp = new RegExp(identity.STABLE_ID_PATTERN.pattern);
	harness.ok('s3_identity STABLE_ID_PATTERN admits the root and the CURIE forms, and no http IRI', ['educoredmeontology:root', 'edc:Meaning', 'edc:MeaningShape-inHub', 'edc:ontology/shapes', 'skos:Concept'].every((oneId) => stableIdRegExp.test(oneId)) && !stableIdRegExp.test(`${EDC_NAMESPACE_IRI}Meaning`), identity.STABLE_ID_PATTERN.pattern);
	const uriScheme = JSON.parse(fs.readFileSync(path.join(TREE_ROOT, 'lib', 'edc-uri', 'uriScheme.json'), 'utf8'));
	const reserved = identity.reservedFirstSegmentListOf({ uriScheme });
	harness.ok('s3_naming the reserved first segments are read from uriScheme.json (layer, manifest and assertion among them)', Array.isArray(reserved.reservedFirstSegmentList) && ['assertion', 'layer', 'manifest'].every((oneSegment) => reserved.reservedFirstSegmentList.indexOf(oneSegment) !== -1), JSON.stringify(reserved));
	harness.ok('s3_naming a placeholder segment reserves nothing ({standardName} is not a name)', Array.isArray(reserved.reservedFirstSegmentList) && reserved.reservedFirstSegmentList.every((oneSegment) => oneSegment.indexOf('{') === -1), JSON.stringify(reserved.reservedFirstSegmentList));
	const withPlantedKind = { ...uriScheme, kindList: uriScheme.kindList.concat([{ kind: 'zzPlanted', template: 'Meaning/{x}' }]) };
	harness.ok('s3_naming a first segment the scheme gains is reserved at once (read, not copied)', identity.reservedFirstSegmentListOf({ uriScheme: withPlantedKind }).reservedFirstSegmentList.indexOf('Meaning') !== -1, 'Meaning not reserved');
	harness.match('s3_naming REFUSED: a scheme with no kindList', identity.reservedFirstSegmentListOf({ uriScheme: {} }).problemText || '', /no kindList/);
	const namingProblemFor = (localName) => identity.namingProblemOf({ stableId: `edc:${localName}`, localName, reservedFirstSegmentList: reserved.reservedFirstSegmentList || [], standardSource: STANDARD_SOURCE });
	harness.match('s3_naming REFUSED: a term named layer', namingProblemFor('layer') || '', /first segment the address scheme uses/);
	harness.match('s3_naming REFUSED: a term named manifest/x (its first segment)', namingProblemFor('manifest/x') || '', /'manifest'/);
	harness.match('s3_naming REFUSED: a term named for the standard', namingProblemFor(STANDARD_SOURCE) || '', /standard's own name/);
	harness.ok('s3_naming admitted: edc:Meaning and edc:ontology/shapes', namingProblemFor('Meaning') === undefined && namingProblemFor('ontology/shapes') === undefined, `${namingProblemFor('Meaning')} ${namingProblemFor('ontology/shapes')}`);
	next('', args);
});

// ---------------------------------------------------------------------------------------------------------------------------
// step 4 — the loader: both files through the shared reader, the version from owl:versionIRI, the two files' agreement, and the
// refusal of a changed text under an old version label (work order 4.2)
// ---------------------------------------------------------------------------------------------------------------------------
const VERSION_IRI_TEXT = 'owl:versionIRI <https://w3id.org/EDUcore/ontology/0.1>';
const VERSION_INFO_TEXT = 'owl:versionInfo "0.1 draft"';
// fixtureContainerFrom — a fresh standardSourceData/ holding snapshot 01 (copied) and, per entry, a snapshot edited from it; the edit
// rewrites each named file's text and its SHA256SUMS line, so the framework's own checksum check would also pass
const fixtureContainerFrom = ({ containerName, editedSnapshotList }) => {
	const containerDirPath = path.join(temporaryDirPath, containerName, 'standardSourceData');
	fs.mkdirSync(containerDirPath, { recursive: true });
	fs.cpSync(SNAPSHOT_DIR, path.join(containerDirPath, '01'), { recursive: true });
	editedSnapshotList.forEach(({ snapshotName, textEditByFileName }) => {
		const snapshotDirPath = path.join(containerDirPath, snapshotName);
		fs.cpSync(SNAPSHOT_DIR, snapshotDirPath, { recursive: true });
		const sumsPath = path.join(snapshotDirPath, 'SHA256SUMS');
		Object.keys(textEditByFileName).forEach((fileName) => {
			const filePath = path.join(snapshotDirPath, fileName);
			const originalHash = sha256Of(filePath);
			const editedText = textEditByFileName[fileName](fs.readFileSync(filePath, 'utf8'));
			fs.writeFileSync(filePath, editedText);
			fs.writeFileSync(sumsPath, fs.readFileSync(sumsPath, 'utf8').replace(originalHash, sha256Of(filePath)));
		});
	});
	return containerDirPath;
};
const toVersion = (versionLabel) => (turtleText) => turtleText.replace(VERSION_IRI_TEXT, VERSION_IRI_TEXT.replace('0.1', versionLabel)).replace(VERSION_INFO_TEXT, VERSION_INFO_TEXT.replace('0.1', versionLabel));
const oneCharacterChanged = (turtleText) => turtleText.replace('# EDUcore ontology, version 0.1', '# EDUcore ontology, version 0.l');
taskList.push((args, next) => {
	harness.section('step 4 — the loader and the version rules');
	const sourceProfile = require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologySourceProfile.json'));
	const turtleLoader = require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologyTurtleLoader'));
	const loadSnapshot = turtleLoader.loadSnapshotWith({ sourceProfile });
	const loadOutcomeOf = (snapshotDirPath) => {
		let outcome;
		loadSnapshot({ sourcePath: snapshotDirPath }, (loadError, loaded) => {
			outcome = { loadError, loaded };
		});
		return outcome;
	};
	const clean = loadOutcomeOf(SNAPSHOT_DIR);
	harness.ok('s4_loader snapshot 01 loads', !clean.loadError, clean.loadError);
	harness.equal('s4_loader version 0.1 from owl:versionIRI, versionInfo "0.1 draft" in both files', JSON.stringify(clean.loaded ? [clean.loaded.version, clean.loaded.versionInfo] : null), JSON.stringify(['0.1', '0.1 draft']));
	harness.equal('s4_loader the two files, through the shared reader: 928 and 482 triples (rdflib and the reader, Phase 2)', JSON.stringify(clean.loaded ? clean.loaded.fileReadingList.map((oneReading) => [oneReading.sourceFileName, oneReading.tripleList.length]) : null), JSON.stringify([[ONTOLOGY_FILE_NAME, 928], [SHAPES_FILE_NAME, 482]]));
	harness.equal('s4_loader the merged prefixes include edc: as the EDUcore root', clean.loaded ? clean.loaded.iriByPrefix.edc : null, EDC_NAMESPACE_IRI);

	const collisionDir = fixtureContainerFrom({ containerName: 'versionCollision', editedSnapshotList: [{ snapshotName: '02', textEditByFileName: { [ONTOLOGY_FILE_NAME]: oneCharacterChanged } }] });
	const collision = loadOutcomeOf(path.join(collisionDir, '02'));
	harness.match('s4_version REFUSED: snapshot 02 differs from 01 by one character and still says 0.1', String(collision.loadError || 'ACCEPTED'), /states version '0\.1', as snapshot 01 does, but its educoreOntology\.ttl differs/);
	const admittedDir = fixtureContainerFrom({ containerName: 'versionAdmitted', editedSnapshotList: [{ snapshotName: '02', textEditByFileName: { [ONTOLOGY_FILE_NAME]: (text) => toVersion('0.2')(oneCharacterChanged(text)), [SHAPES_FILE_NAME]: toVersion('0.2') } }] });
	const admitted = loadOutcomeOf(path.join(admittedDir, '02'));
	harness.ok('s4_version admitted: the same changed text saying 0.2', !admitted.loadError && admitted.loaded.version === '0.2', admitted.loadError || JSON.stringify(admitted.loaded && admitted.loaded.version));
	const disagreeDir = fixtureContainerFrom({ containerName: 'versionDisagree', editedSnapshotList: [{ snapshotName: '02', textEditByFileName: { [SHAPES_FILE_NAME]: toVersion('0.2') } }] });
	harness.match('s4_version REFUSED: the two files disagree on owl:versionInfo', String(loadOutcomeOf(path.join(disagreeDir, '02')).loadError || 'ACCEPTED'), /disagree on owl:versionInfo/);
	const noVersionIriDir = fixtureContainerFrom({ containerName: 'noVersionIri', editedSnapshotList: [{ snapshotName: '02', textEditByFileName: { [ONTOLOGY_FILE_NAME]: (text) => text.replace(`${VERSION_IRI_TEXT} ;\n`, '') } }] });
	harness.match('s4_version REFUSED: the ontology file states no owl:versionIRI', String(loadOutcomeOf(path.join(noVersionIriDir, '02')).loadError || 'ACCEPTED'), /states no owl:versionIRI/);
	const prefixConflictDir = fixtureContainerFrom({ containerName: 'prefixConflict', editedSnapshotList: [{ snapshotName: '02', textEditByFileName: { [SHAPES_FILE_NAME]: (text) => text.replace('@prefix skos: <http://www.w3.org/2004/02/skos/core#> .', '@prefix skos: <https://example.org/skos#> .') } }] });
	harness.match('s4_loader REFUSED: one prefix bound to two IRIs across the files', String(loadOutcomeOf(path.join(prefixConflictDir, '02')).loadError || 'ACCEPTED'), /prefix 'skos:' is/);
	const unreadableSiblingDir = fixtureContainerFrom({ containerName: 'unreadableSibling', editedSnapshotList: [] });
	fs.mkdirSync(path.join(unreadableSiblingDir, '00'));
	harness.match('s4_version REFUSED: a sibling snapshot that cannot be read is never passed over', String(loadOutcomeOf(path.join(unreadableSiblingDir, '01')).loadError || 'ACCEPTED'), /snapshot 00 beside 01 cannot be read/);
	const reservedLoad = {};
	turtleLoader.loadAddressScheme({}, (loadError, loaded) => Object.assign(reservedLoad, { loadError, loaded }));
	harness.ok('s4_loader the address scheme loads its reserved first segments at run time', !reservedLoad.loadError && reservedLoad.loaded.reservedFirstSegmentList.indexOf('manifest') !== -1, reservedLoad.loadError);
	next('', args);
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(temporaryDirPath, { recursive: true, force: true });
	harness.report();
});
