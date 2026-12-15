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
	harness.equal('s3_identity edc:Meaning is written as its CURIE', JSON.stringify(identity.curieOf({ termIri: `${EDC_NAMESPACE_IRI}Meaning`, iriByPrefix })), JSON.stringify({ curie: 'edc:Meaning', prefixName: 'edc', localName: 'Meaning' }));
	harness.equal('s3_identity a borrowed term\'s CURIE keeps its own prefix (its stableId is scoped: step 11)', identity.curieOf({ termIri: 'http://www.w3.org/2004/02/skos/core#Concept', iriByPrefix }).curie, 'skos:Concept');
	harness.equal('s3_identity the shapes document header is edc:ontology/shapes', identity.curieOf({ termIri: `${EDC_NAMESPACE_IRI}ontology/shapes`, iriByPrefix }).curie, 'edc:ontology/shapes');
	harness.match('s3_identity REFUSED: an IRI no declared prefix covers', identity.curieOf({ termIri: 'https://example.org/x', iriByPrefix }).problemText || '', /no prefix the snapshot declares/);
	harness.match('s3_identity REFUSED: an IRI two declared prefixes cover', identity.curieOf({ termIri: `${EDC_NAMESPACE_IRI}a/b`, iriByPrefix: { ...iriByPrefix, edca: `${EDC_NAMESPACE_IRI}a/` } }).problemText || '', /2 declared prefixes/);
	harness.match('s3_identity REFUSED: a prefix named http', identity.curieOf({ termIri: 'https://e.org/n#x', iriByPrefix: { http: 'https://e.org/n#' } }).problemText || '', /never starts with http/);
	harness.match('s3_identity REFUSED: a local name outside the pattern', identity.curieOf({ termIri: `${EDC_NAMESPACE_IRI}9lives`, iriByPrefix }).problemText || '', /outside/);
	const stableIdRegExp = new RegExp(identity.STABLE_ID_PATTERN.pattern);
	harness.ok('s3_identity STABLE_ID_PATTERN admits the root and the CURIE forms, and no http IRI', ['educoredmeontology:root', 'edc:Meaning', 'edc:MeaningShape-inHub', 'edc:ontology/shapes', 'educoredmeontology:borrowed/skos:Concept'].every((oneId) => stableIdRegExp.test(oneId)) && !stableIdRegExp.test(`${EDC_NAMESPACE_IRI}Meaning`), identity.STABLE_ID_PATTERN.pattern);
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

// ---------------------------------------------------------------------------------------------------------------------------
// step 5 — the forge: the walk, declaration and hooks over snapshot 01. Role counts against the rdflib count committed before any
// forge code (independentRoleCounts.json); identity (D5); every term-to-term statement as an edge or a crossRef; one refusal per
// profile rule, each from a one-statement fixture
// ---------------------------------------------------------------------------------------------------------------------------
// snapshot 01's forge output, pinned. Phase 3 left it at f0bca022…ec732a (and step one's 0.4 profile rows kept it there, b5656bc5). It
// MOVED BY DESIGN when the ontology's descriptive texts were declared for embedding (Phase 5 embed text; the design authority accepted
// that snapshot 01's block changes, so Phase 3's manifest 4faa18aa no longer reproduces): 147 text nodes and 148 EMBEDS_TEXT_OF edges.
// RE-ANCHORED in Phase 5b (was df97e854...74993e): the 21 borrowed terms took educoredmeontology:borrowed/<curie> and termCurie. Proven
// to be the ONLY change: mapping each scoped id back to its CURIE and dropping termCurie gives node and edge SETS equal to the old forge's
// (432 nodes, 734 edges), but for the root, whose standardUsageTips now states the borrowed form (p5b/evidence/compareBeforeAfter.js,
// step2-beforeAfterMapped.txt)
const SNAPSHOT_01_FORGE_SHA256 = 'a5e607e42a11e099bc19960369b1d309bcfc54bfd84b5a04c200ae05eb3ef452';
const INDEPENDENT_COUNTS_PATH = path.join(BUNDLE_DIR, 'test', 'independentCount', 'independentRoleCounts.json');
const forgeOf = ({ sourcePath }, callback) => require(path.join(BUNDLE_DIR, 'forgeEducoredmeontology'))({ embedder: null }).forge({ sourcePath, owner: 'test', skipEmbedding: true }, callback);
const countByOf = (itemList, propertyNameOf) => itemList.reduce((countBy, oneItem) => ({ ...countBy, [propertyNameOf(oneItem)]: (countBy[propertyNameOf(oneItem)] || 0) + 1 }), {});
// a TERM node is one the Turtle describes: not the root, not a framework-minted text node (DmeEmbedText, PLAN-forgeEmbedText)
const EMBED_TEXT_ROLE = require(path.join(TREE_ROOT, 'lib', 'vocabulary', 'vocabulary')).DME_ROLES.EMBED_TEXT;
const isSourceNode = (oneNode) => oneNode.role !== EMBED_TEXT_ROLE;
// the text nodes and EMBEDS_TEXT_OF edges against the rdflib text count committed before the declaration (3ffea15d)
const embedTextCountOf = (forgeResult) => JSON.stringify({ embedTextNodeCount: forgeResult.nodes.filter((oneNode) => oneNode.role === EMBED_TEXT_ROLE).length, embedsTextOfEdgeCount: forgeResult.edges.filter((oneEdge) => oneEdge.type === 'EMBEDS_TEXT_OF').length });
const expectedEmbedTextCountOf = (countFilePath) => { const counted = JSON.parse(fs.readFileSync(countFilePath, 'utf8')); return JSON.stringify({ embedTextNodeCount: counted.embedTextNodeCount, embedsTextOfEdgeCount: counted.embedsTextOfEdgeCount }); };
const EMBED_TEXT_COUNTS_01_PATH = path.join(BUNDLE_DIR, 'test', 'independentCount', 'embedTextCounts-01.json');
const EMBED_TEXT_COUNTS_02_PATH = path.join(BUNDLE_DIR, 'test', 'independentCount', 'embedTextCounts-02.json');
const sortedJson = (countBy) => JSON.stringify(Object.keys(countBy).sort().reduce((sorted, oneName) => ({ ...sorted, [oneName]: countBy[oneName] }), {}));
taskList.push((args, next) => {
	harness.section('step 5 — the forge over snapshot 01');
	forgeOf({ sourcePath: SNAPSHOT_DIR }, (forgeError, forgeResult) => {
		harness.ok('s5_forge snapshot 01 forges', !forgeError, forgeError);
		if (forgeError) {
			next('', args);
			return;
		}
		const independentCounts = JSON.parse(fs.readFileSync(INDEPENDENT_COUNTS_PATH, 'utf8'));
		harness.equal('s5_forge role counts of the described terms equal the independent rdflib count (committed before the forge)', sortedJson(countByOf(forgeResult.nodes.filter(isSourceNode), (oneNode) => oneNode.role)), sortedJson(independentCounts.nodeCountByRole));
		harness.equal('s5_embedText text nodes and EMBEDS_TEXT_OF edges equal the rdflib text count (committed before the declaration)', embedTextCountOf(forgeResult), expectedEmbedTextCountOf(EMBED_TEXT_COUNTS_01_PATH));
		harness.equal('s5_forge version 0.1, self-described by the ontology', JSON.stringify([forgeResult.metadata.version, forgeResult.metadata.versionSource]), JSON.stringify(['0.1', 'spec']));
		harness.ok('s5_identity no stableId starts with http (D5)', forgeResult.nodes.every((oneNode) => !/^http/i.test(oneNode.stableId)), forgeResult.nodes.filter((oneNode) => /^http/i.test(oneNode.stableId)).map((oneNode) => oneNode.stableId).join(', '));
		const termNodeList = forgeResult.nodes.filter((oneNode) => oneNode.role !== 'DmeStandardRoot' && isSourceNode(oneNode));
		harness.ok('s5_identity every term carries its full IRI as termIri, and its stableId is that IRI under a declared prefix', termNodeList.every((oneNode) => typeof oneNode.properties.termIri === 'string' && /^https?:\/\//.test(oneNode.properties.termIri)), 'a term without termIri');
		harness.equal('s5_identity edc:Meaning is <https://w3id.org/EDUcore/Meaning>', (forgeResult.nodes.find((oneNode) => oneNode.stableId === 'edc:Meaning') || { properties: {} }).properties.termIri, `${EDC_NAMESPACE_IRI}Meaning`);
		harness.ok('s5_forge every node has _source EDUcoreDmeOntology', forgeResult.nodes.every((oneNode) => oneNode.properties._source === STANDARD_SOURCE), 'a node of another source');
		const nodeByStableId = forgeResult.nodes.reduce((byStableId, oneNode) => ({ ...byStableId, [oneNode.stableId]: oneNode }), {});
		const borrowedNodeList = termNodeList.filter((oneNode) => !oneNode.properties.termIri.startsWith(EDC_NAMESPACE_IRI));
		harness.equal('s5_forge the borrowed terms (21, the rdflib census: the work order said twenty) each hang from its file\'s header (D6)', JSON.stringify([borrowedNodeList.length, borrowedNodeList.every((oneNode) => nodeByStableId[oneNode.properties.parentId] && JSON.parse(nodeByStableId[oneNode.properties.parentId].properties.rdfTypeList).indexOf('http://www.w3.org/2002/07/owl#Ontology') !== -1 && nodeByStableId[oneNode.properties.parentId].properties.sourceFileName === oneNode.properties.sourceFileName)]), JSON.stringify([independentCounts.nodeCountByReason.borrowedTerm, true]));
		const conceptNodeList = forgeResult.nodes.filter((oneNode) => oneNode.role === 'DmeOptionValue');
		harness.ok('s5_forge every concept hangs from a concept scheme by HAS_VALUE', conceptNodeList.length > 0 && conceptNodeList.every((oneNode) => forgeResult.edges.some((oneEdge) => oneEdge.type === 'HAS_VALUE' && oneEdge.toRef.id === oneNode.stableId && nodeByStableId[oneEdge.fromRef.id].role === 'DmeOptionSet')), 'a concept without its scheme');
		harness.ok('s5_forge no node carries a property named key (polyArch2)', forgeResult.nodes.every((oneNode) => oneNode.properties.key === undefined), 'a key property');
		const crossRefRawList = forgeResult.nodes.reduce((rawList, oneNode) => rawList.concat(JSON.parse(oneNode.properties.crossRefs || '[]').map((oneCrossRef) => oneCrossRef.raw)), []);
		harness.ok('s5_forge no crossRef names a term the snapshot defines (a defined term is an edge)', crossRefRawList.length > 0 && crossRefRawList.every((rawIri) => !termNodeList.some((oneNode) => oneNode.properties.termIri === rawIri)), JSON.stringify(crossRefRawList.filter((rawIri) => termNodeList.some((oneNode) => oneNode.properties.termIri === rawIri))));
		harness.ok('s5_forge xsd:string rides in crossRefs (a datatype IRI is not a term of the ontology)', crossRefRawList.indexOf('http://www.w3.org/2001/XMLSchema#string') !== -1, 'xsd:string absent');
		harness.equal('s5_forge snapshot 01 output is byte-identical to its pin (sha256 of nodes+edges; moved only by the embed-text declaration)', crypto.createHash('sha256').update(JSON.stringify({ nodes: forgeResult.nodes, edges: forgeResult.edges })).digest('hex'), SNAPSHOT_01_FORGE_SHA256);
		forgeOf({ sourcePath: SNAPSHOT_DIR }, (secondError, secondResult) => {
			harness.ok('s5_forge determinism: a second forge is byte-identical', !secondError && JSON.stringify({ nodes: secondResult.nodes, edges: secondResult.edges }) === JSON.stringify({ nodes: forgeResult.nodes, edges: forgeResult.edges }), secondError || 'the two forges differ');
			next('', { ...args, forgeResult });
		});
	});
});

// step 6a — the graph contract's property-name rule over this forge's output (test-listValuedProperties (d) runs it over frozen gold
// censuses only, so a new forge would first meet it when it joins a gold): a name ending in List or Keys is list-valued or exempt
taskList.push((args, next) => {
	harness.section('step 6a — the graph contract name rule over the forged property names');
	const { LIST_VALUED_PROPERTY_NAME_LIST, LIST_NAME_RULE_EXEMPTION_BY_NAME } = require(path.join(TREE_ROOT, 'lib', 'vocabulary', 'vocabulary'));
	const propertyNameList = args.forgeResult ? Array.from(new Set(args.forgeResult.nodes.reduce((nameList, oneNode) => nameList.concat(Object.keys(oneNode.properties)), []))).sort() : [];
	const offenderList = propertyNameList.filter((onePropertyName) => /(List|Keys)$/.test(onePropertyName) && LIST_VALUED_PROPERTY_NAME_LIST.indexOf(onePropertyName) === -1 && !LIST_NAME_RULE_EXEMPTION_BY_NAME[onePropertyName]);
	const { INTEGER_VALUED_PROPERTY_NAME_LIST } = require(path.join(TREE_ROOT, 'lib', 'vocabulary', 'vocabulary'));
	const integerNameList = propertyNameList.filter((onePropertyName) => INTEGER_VALUED_PROPERTY_NAME_LIST.indexOf(onePropertyName) !== -1);
	const nonIntegerList = integerNameList.filter((onePropertyName) => args.forgeResult.nodes.some((oneNode) => oneNode.properties[onePropertyName] !== undefined && !Number.isInteger(oneNode.properties[onePropertyName])));
	harness.ok('s6_contract every forged property the graph contract types INTEGER is an integer (minCount, maxCount, depth)', integerNameList.indexOf('minCount') !== -1 && nonIntegerList.length === 0, JSON.stringify({ integerNameList, nonIntegerList }));
	harness.ok('s6_contract every forged property name ending in List or Keys is list-valued or exempt (rdfTypeList: exempt for DCMI)', propertyNameList.length > 0 && offenderList.length === 0, JSON.stringify(offenderList));
	next('', args);
});

// one fixture per profile rule: a single snapshot 01 whose named file gains the given text (SHA256SUMS rewritten to match)
const REFUSAL_FIXTURE_LIST = Object.freeze([
	{ ruleName: 'unreadPredicate', appendText: 'edc:Meaning edc:zzUnreadPredicate "x" .', expectedPattern: /a predicate the profile does not read/ },
	{ ruleName: 'unreadType', appendText: 'edc:ZzThing a skos:Collection .', expectedPattern: /neither maps to a role nor carries/ },
	{ ruleName: 'twoRoleTypes', appendText: 'edc:ZzThing a owl:Class , skos:ConceptScheme .', expectedPattern: /2 role-deciding rdf:type/ },
	{ ruleName: 'literalDatatype', appendText: 'edc:ZzThing a owl:Class ; rdfs:label "x" .', expectedPattern: /has a literal of datatype/ },
	{ ruleName: 'oneValueTwice', appendText: 'edc:ZzThing a owl:Class ; rdfs:label "x"@en , "y"@en .', expectedPattern: /states label 2 times/ },
	{ ruleName: 'danglingTarget', appendText: 'edc:ZzThing a owl:Class ; rdfs:subClassOf edc:ZzNowhere .', expectedPattern: /a dangling target is refused/ },
	{ ruleName: 'crossRefToDefinedTerm', appendText: 'edc:ZzThing a owl:Class ; rdfs:seeAlso edc:Meaning .', expectedPattern: /only toward another vocabulary's IRI/ },
	{ ruleName: 'literalWhereIri', appendText: 'edc:ZzThing a owl:Class ; rdfs:subClassOf "x" .', expectedPattern: /has a literal object/ },
	{ ruleName: 'iriWhereLiteral', appendText: 'edc:ZzThing a owl:Class ; rdfs:label edc:Meaning .', expectedPattern: /has an IRI object/ },
	{ ruleName: 'integerNotPlain', fileName: SHAPES_FILE_NAME, appendText: 'edc:ZzShape a sh:PropertyShape ; sh:path edc:Meaning ; sh:minCount "01"^^xsd:integer .', expectedPattern: /which is not a plain integer/ },
	{ ruleName: 'listOfLiterals', appendText: 'edc:ZzThing a owl:Class ; owl:disjointUnionOf ( "x" ) .', expectedPattern: /holds a literal item/ },
	{ ruleName: 'listWhereIri', appendText: 'edc:ZzThing a owl:Class ; rdfs:subClassOf ( edc:Meaning ) .', expectedPattern: /has a blank-node \(list\) object/ },
	{ ruleName: 'subjectInBothFiles', fileName: SHAPES_FILE_NAME, appendText: 'edc:Meaning rdfs:seeAlso <https://example.org/x> .', expectedPattern: /is stated in educoreOntology\.ttl and in educoreOntologyShapes\.ttl/ },
	{ ruleName: 'conceptInNoScheme', appendText: 'edc:ZzThing a edc:ClaimKind .', expectedPattern: /exactly one concept scheme/ },
	{ ruleName: 'inSchemeOnNonConcept', appendText: 'edc:ZzThing a owl:Class ; skos:inScheme edc:Meaning .', expectedPattern: /which only a concept may/ },
	{ ruleName: 'untypedUnread', appendText: 'edc:ZzThing rdfs:label "x"@en .', expectedPattern: /has no rdf:type/ },
	{ ruleName: 'headerWithAnotherType', appendText: 'edc:ontology a owl:Class .', expectedPattern: /a header is a header only/ },
	{ ruleName: 'subjectUnderNoPrefix', appendText: '<https://example.org/zz> a owl:Class .', expectedPattern: /no prefix the snapshot declares/ },
	{ ruleName: 'termNamedForAddress', appendText: 'edc:layer a owl:Class .', expectedPattern: /a first segment the address scheme uses/ },
	{ ruleName: 'termNamedForStandard', appendText: 'edc:EDUcoreDmeOntology a owl:Class .', expectedPattern: /the standard's own name/ },
]);
const refusalSnapshotFrom = ({ ruleName, fileName, appendText }) => {
	const snapshotDirPath = path.join(temporaryDirPath, 'refusal', ruleName, 'standardSourceData', '01');
	fs.mkdirSync(path.dirname(snapshotDirPath), { recursive: true });
	fs.cpSync(SNAPSHOT_DIR, snapshotDirPath, { recursive: true });
	const filePath = path.join(snapshotDirPath, fileName);
	const originalHash = sha256Of(filePath);
	fs.appendFileSync(filePath, `\n${appendText}\n`);
	const sumsPath = path.join(snapshotDirPath, 'SHA256SUMS');
	fs.writeFileSync(sumsPath, fs.readFileSync(sumsPath, 'utf8').replace(originalHash, sha256Of(filePath)));
	return snapshotDirPath;
};
taskList.push((args, next) => {
	harness.section('step 5 — one refusal per profile rule');
	const refusalTaskList = new taskListPlus();
	REFUSAL_FIXTURE_LIST.forEach(({ ruleName, fileName = ONTOLOGY_FILE_NAME, appendText, expectedPattern }) => {
		refusalTaskList.push((refusalArgs, nextRefusal) => {
			forgeOf({ sourcePath: refusalSnapshotFrom({ ruleName, fileName, appendText }) }, (forgeError) => {
				harness.match(`s5_refusal REFUSED by name: ${ruleName}`, String(forgeError || 'ACCEPTED'), expectedPattern);
				nextRefusal('', refusalArgs);
			});
		});
	});
	const walk = require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologyWalk'));
	const planArgs = { loaded: { fileReadingList: [], iriByPrefix: {} }, reservedFirstSegmentList: ['layer'], sourceProfile: require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologySourceProfile.json')), rootStableId: 'educoredmeontology:root', standardSource: STANDARD_SOURCE };
	harness.match('s5_refusal REFUSED by name: the walk given no standard name (the naming rule would pass every term)', String(walk.graphPlanOf({ ...planArgs, standardSource: undefined }).problemText || 'ACCEPTED'), /the standard's name is undefined/);
	harness.match('s5_refusal REFUSED by name: the walk given no reserved first segments', String(walk.graphPlanOf({ ...planArgs, reservedFirstSegmentList: [] }).problemText || 'ACCEPTED'), /reserved first segments are \[\]/);
	pipeRunner(refusalTaskList.getList(), {}, () => next('', args));
});

// ---------------------------------------------------------------------------------------------------------------------------
// step 7 — the round trip over the graph double (no Docker): clean is invented 0, lost 0, omitted 0; each RED twin seen red
// ---------------------------------------------------------------------------------------------------------------------------
const cloneJson = (anything) => JSON.parse(JSON.stringify(anything));
const verdictOverDouble = ({ forgeResult, outputName, snapshotPath = SNAPSHOT_DIR }, callback) => {
	const roundTripHarness = require(path.join(TREE_ROOT, 'lib', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();
	const outputPath = path.join(temporaryDirPath, 'roundTrip', outputName);
	fs.mkdirSync(outputPath, { recursive: true });
	require(path.join(BUNDLE_DIR, 'roundTripValidator')).validateWithReader({ reader: roundTripHarness.graphDoubleFrom({ forgeResult }), snapshotPath, outputPath, graphIdentity: { containerName: 'graphDouble' } }, callback);
};
const verdictSummaryOf = (verdict) => JSON.stringify(verdict ? { roundTripClean: verdict.roundTripClean, inventedTotal: verdict.inventedTotal, lostTotal: verdict.lostTotal, explicitlyOmittedTotal: verdict.explicitlyOmittedTotal } : null);
// each twin: a change to the forged graph, and what the verdict must then say
const ROUND_TRIP_TWIN_LIST = Object.freeze([
	{ twinName: 'a dropped SUBCLASS_OF edge is lost', mutate: (graph) => ({ ...graph, edges: graph.edges.filter((oneEdge, edgeIndex) => edgeIndex !== graph.edges.findIndex((candidateEdge) => candidateEdge.type === 'SUBCLASS_OF')) }), isRed: (verdictError, verdict) => !verdictError && verdict.lostTotal === 1 && verdict.inventedTotal === 0 },
	{ twinName: 'a dropped HAS_VALUE edge loses the skos:inScheme triple and the concept\'s owner', mutate: (graph) => ({ ...graph, edges: graph.edges.filter((oneEdge, edgeIndex) => edgeIndex !== graph.edges.findIndex((candidateEdge) => candidateEdge.type === 'HAS_VALUE')) }), isRed: (verdictError, verdict) => !verdictError && verdict.lostTotal === 2 },
	{ twinName: 'a list item reordered is lost and invented', mutate: (graph) => { const changed = cloneJson(graph); const listNode = changed.nodes.find((oneNode) => oneNode.properties.shaclOrJson !== undefined); listNode.properties.shaclOrJson = JSON.stringify(JSON.parse(listNode.properties.shaclOrJson).reverse()); return changed; }, isRed: (verdictError, verdict) => !verdictError && verdict.lostTotal === 1 && verdict.inventedTotal === 1 },
	{ twinName: 'a borrowed term moved to the root is a structure mismatch', mutate: (graph) => { const changed = cloneJson(graph); const borrowedNode = changed.nodes.find((oneNode) => oneNode.stableId === 'educoredmeontology:borrowed/skos:Concept'); borrowedNode.properties.parentId = 'educoredmeontology:root'; return changed; }, isRed: (verdictError, verdict) => !verdictError && verdict.lostTotal === 1 && verdict.inventedTotal === 1 },
	{ twinName: 'a phantom class is invented', mutate: (graph) => { const changed = cloneJson(graph); const templateNode = changed.nodes.find((oneNode) => oneNode.stableId === 'edc:Meaning'); changed.nodes.push({ ...cloneJson(templateNode), stableId: 'edc:ZzPhantom', properties: { ...cloneJson(templateNode.properties), termIri: `${EDC_NAMESPACE_IRI}ZzPhantom`, name: 'ZzPhantom', path: 'edc:ZzPhantom' } }); return changed; }, isRed: (verdictError, verdict) => !verdictError && verdict.inventedTotal > 0 },
	{ twinName: 'a duplicate node is a fault', mutate: (graph) => { const changed = cloneJson(graph); changed.nodes.push(cloneJson(changed.nodes.find((oneNode) => oneNode.stableId === 'edc:Meaning'))); return changed; }, isRed: (verdictError) => /stableId 'edc:Meaning'/.test(String(verdictError)) },
	{ twinName: 'an unread property is a fault', mutate: (graph) => { const changed = cloneJson(graph); changed.nodes.find((oneNode) => oneNode.stableId === 'edc:Meaning').properties.zzUnread = 'x'; return changed; }, isRed: (verdictError) => /zzUnread/.test(String(verdictError)) },
	{ twinName: 'a term without rdfTypeList is a fault (never read as no types)', mutate: (graph) => { const changed = cloneJson(graph); delete changed.nodes.find((oneNode) => oneNode.stableId === 'edc:PrefixEdc').properties.rdfTypeList; return changed; }, isRed: (verdictError) => /carries no rdfTypeList/.test(String(verdictError)) },
	{ twinName: 'a literal datatype changed is lost and invented', mutate: (graph) => { const changed = cloneJson(graph); const countNode = changed.nodes.find((oneNode) => typeof oneNode.properties.minCount === 'number'); countNode.properties.minCount = countNode.properties.minCount + 1; return changed; }, isRed: (verdictError, verdict) => !verdictError && verdict.lostTotal === 1 && verdict.inventedTotal === 1 },
]);
taskList.push((args, next) => {
	harness.section('step 7 — the round trip over the graph double, and its RED twins');
	if (!args.forgeResult) {
		harness.ok('s7_roundTrip the forge result exists', false, 'step 5 produced none');
		next('', args);
		return;
	}
	verdictOverDouble({ forgeResult: args.forgeResult, outputName: 'clean' }, (verdictError, verdict) => {
		harness.ok('s7_roundTrip clean: invented 0, lost 0, omitted 0 over every triple of both files', !verdictError && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0 && verdict.explicitlyOmittedTotal === 0, verdictError || verdictSummaryOf(verdict));
		const twinTaskList = new taskListPlus();
		ROUND_TRIP_TWIN_LIST.forEach(({ twinName, mutate, isRed }, twinIndex) => {
			twinTaskList.push((twinArgs, nextTwin) => {
				verdictOverDouble({ forgeResult: mutate({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges }), outputName: `twin${twinIndex}` }, (twinError, twinVerdict) => {
					harness.ok(`s7_roundTrip twin observed RED: ${twinName}`, isRed(twinError, twinVerdict), twinError || verdictSummaryOf(twinVerdict));
					nextTwin('', twinArgs);
				});
			});
		});
		pipeRunner(twinTaskList.getList(), {}, () => next('', args));
	});
});

// the brief's planted fault: one triple removed from a copy of the source. The copy is forged (so the graph lacks the triple, as a forge
// that dropped it would), and the round trip is judged against the ORIGINAL source: it must report exactly lost 1, invented 0.
const PLANTED_TRIPLE_TEXT = '    rdfs:subClassOf edc:ElementSource ;\n';
const PLANTED_CONTEXT_TEXT = 'edc:StandardVersion a owl:Class ;\n';
taskList.push((args, next) => {
	harness.section('step 7 — planted: one triple removed from a copy of the source');
	const plantedDirPath = path.join(temporaryDirPath, 'removedTriple', 'standardSourceData', '01');
	fs.mkdirSync(path.dirname(plantedDirPath), { recursive: true });
	fs.cpSync(SNAPSHOT_DIR, plantedDirPath, { recursive: true });
	const plantedFilePath = path.join(plantedDirPath, ONTOLOGY_FILE_NAME);
	const originalHash = sha256Of(plantedFilePath);
	const originalText = fs.readFileSync(plantedFilePath, 'utf8');
	const plantedText = originalText.replace(PLANTED_CONTEXT_TEXT + PLANTED_TRIPLE_TEXT, PLANTED_CONTEXT_TEXT);
	harness.ok('s7_planted the removed line (edc:StandardVersion rdfs:subClassOf edc:ElementSource) was found once', originalText.split(PLANTED_CONTEXT_TEXT + PLANTED_TRIPLE_TEXT).length === 2, 'context absent or repeated');
	fs.writeFileSync(plantedFilePath, plantedText);
	const sumsPath = path.join(plantedDirPath, 'SHA256SUMS');
	fs.writeFileSync(sumsPath, fs.readFileSync(sumsPath, 'utf8').replace(originalHash, sha256Of(plantedFilePath)));
	forgeOf({ sourcePath: plantedDirPath }, (forgeError, plantedForgeResult) => {
		if (forgeError) {
			harness.ok('s7_planted the copy forges', false, forgeError);
			next('', args);
			return;
		}
		verdictOverDouble({ forgeResult: plantedForgeResult, outputName: 'removedTriple' }, (verdictError, verdict) => {
			harness.ok('s7_planted one triple removed from a copy of the source, judged against the original: lost 1, invented 0', !verdictError && verdict.lostTotal === 1 && verdict.inventedTotal === 0, verdictError || verdictSummaryOf(verdict));
			next('', args);
		});
	});
});

// ---------------------------------------------------------------------------------------------------------------------------
// step 8 — snapshot 02: ontology 0.4 (educoreOntologyForge Phase 5, step one). The pinned text; the version and the document address
// read from the Turtle and never from a constant; role counts against the rdflib count committed BEFORE the forge first ran on 0.4
// (independentRoleCounts-02.json, commit 29be2e09); the round trip; parserDescriptor.ini pins 02 as the default snapshot
// ---------------------------------------------------------------------------------------------------------------------------
const SNAPSHOT_02_DIR = path.join(BUNDLE_DIR, 'assets', 'standardSourceData', '02');
// checked on the authority copy by NIMBLE_MANTEL, 2026-12-12 (Phase 5 brief, step one)
const PINNED_02_SHA256_BY_FILE_NAME = Object.freeze({
	[ONTOLOGY_FILE_NAME]: '5c1a9181edcd89abca02ddf596bdf39db617e5d7eb496e133a7939d96d826354',
	[SHAPES_FILE_NAME]: 'd4ea9760b515db9166048d6c900ea96602c03262ee64ef05d23d55977a25846a',
});
const INDEPENDENT_COUNTS_02_PATH = path.join(BUNDLE_DIR, 'test', 'independentCount', 'independentRoleCounts-02.json');
const OWL_ONTOLOGY_TYPE_IRI = 'http://www.w3.org/2002/07/owl#Ontology';
// the 0.4 document address as written in the Turtle; used ONLY to respell a fixture, never to read the version
const DOCUMENT_ADDRESS_02_TEXT = 'https://w3id.org/EDUcore/ontologies/dme';
const RESPELLED_DOCUMENT_ADDRESS_TEXT = 'https://w3id.org/EDUcore/ontologies/zzRespelled';
// fixtureFrom02 — a fresh standardSourceData/ holding ONLY a copy of snapshot 02 under the given name, each named file edited and its
// SHA256SUMS line rewritten
const fixtureFrom02 = ({ containerName, textEditByFileName }) => {
	const snapshotDirPath = path.join(temporaryDirPath, containerName, 'standardSourceData', '02');
	fs.mkdirSync(path.dirname(snapshotDirPath), { recursive: true });
	fs.cpSync(SNAPSHOT_02_DIR, snapshotDirPath, { recursive: true });
	const sumsPath = path.join(snapshotDirPath, 'SHA256SUMS');
	Object.keys(textEditByFileName).forEach((fileName) => {
		const filePath = path.join(snapshotDirPath, fileName);
		const originalHash = sha256Of(filePath);
		fs.writeFileSync(filePath, textEditByFileName[fileName](fs.readFileSync(filePath, 'utf8')));
		fs.writeFileSync(sumsPath, fs.readFileSync(sumsPath, 'utf8').replace(originalHash, sha256Of(filePath)));
	});
	return snapshotDirPath;
};
taskList.push((args, next) => {
	harness.section('step 8 — snapshot 02 (ontology 0.4): the pinned text, its version, its address, read from the Turtle');
	Object.keys(PINNED_02_SHA256_BY_FILE_NAME).forEach((fileName) => {
		harness.equal(`s8_snapshot02 ${fileName} is the pinned 0.4 text`, sha256Of(path.join(SNAPSHOT_02_DIR, fileName)), PINNED_02_SHA256_BY_FILE_NAME[fileName]);
	});
	const sumsPath = path.join(SNAPSHOT_02_DIR, 'SHA256SUMS');
	const sumsLineList = fs.existsSync(sumsPath) ? fs.readFileSync(sumsPath, 'utf8').split('\n').filter((oneLine) => oneLine !== '') : [];
	harness.equal('s8_snapshot02 SHA256SUMS lists the two Turtle files and the provenance record', JSON.stringify(sumsLineList.map((oneLine) => oneLine.slice(66)).sort()), JSON.stringify([ONTOLOGY_FILE_NAME, SHAPES_FILE_NAME, 'standardSourceLocation'].sort()));
	harness.ok('s8_snapshot02 every SHA256SUMS line matches its file', sumsLineList.length > 0 && sumsLineList.every((oneLine) => oneLine.slice(0, 64) === sha256Of(path.join(SNAPSHOT_02_DIR, oneLine.slice(66)))), 'a stale line');

	const independentCounts02 = JSON.parse(fs.readFileSync(INDEPENDENT_COUNTS_02_PATH, 'utf8'));
	harness.equal('s8_snapshot02 the independent count was made over this very text', JSON.stringify(independentCounts02.sourceSha256ByFile), JSON.stringify(PINNED_02_SHA256_BY_FILE_NAME));
	const sourceProfile = require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologySourceProfile.json'));
	const loadSnapshot = require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologyTurtleLoader')).loadSnapshotWith({ sourceProfile });
	const loadOutcomeOf = (snapshotDirPath) => {
		let outcome;
		loadSnapshot({ sourcePath: snapshotDirPath }, (loadError, loaded) => {
			outcome = { loadError, loaded };
		});
		return outcome;
	};
	const clean = loadOutcomeOf(SNAPSHOT_02_DIR);
	harness.ok('s8_loader snapshot 02 loads beside 01', !clean.loadError, clean.loadError);
	harness.equal('s8_loader version 0.4 from owl:versionIRI, versionInfo "0.4 draft" in both files', JSON.stringify(clean.loaded ? [clean.loaded.version, clean.loaded.versionInfo] : null), JSON.stringify(['0.4', '0.4 draft']));
	harness.equal('s8_loader the two files through the shared reader: the triple counts rdflib made', JSON.stringify(clean.loaded ? clean.loaded.fileReadingList.map((oneReading) => [oneReading.sourceFileName, oneReading.tripleList.length]) : null), JSON.stringify([ONTOLOGY_FILE_NAME, SHAPES_FILE_NAME].map((fileName) => [fileName, independentCounts02.tripleCountByFile[fileName]])));
	const respelledDirPath = fixtureFrom02({ containerName: 'respelledAddress', textEditByFileName: { [ONTOLOGY_FILE_NAME]: (text) => text.split(DOCUMENT_ADDRESS_02_TEXT).join(RESPELLED_DOCUMENT_ADDRESS_TEXT), [SHAPES_FILE_NAME]: (text) => text.split(DOCUMENT_ADDRESS_02_TEXT).join(RESPELLED_DOCUMENT_ADDRESS_TEXT) } });
	const respelled = loadOutcomeOf(respelledDirPath);
	harness.ok('s8_version the document address is read, not held: the text respelled to another address still gives 0.4', !respelled.loadError && respelled.loaded.version === '0.4', respelled.loadError || JSON.stringify(respelled.loaded && respelled.loaded.version));
	const disagreeDirPath = fixtureFrom02({ containerName: 'versionDisagree02', textEditByFileName: { [SHAPES_FILE_NAME]: (text) => text.replace('owl:versionInfo "0.4 draft"', 'owl:versionInfo "0.5 draft"') } });
	harness.match('s8_version REFUSED: a 0.4 snapshot whose two files disagree on owl:versionInfo', String(loadOutcomeOf(disagreeDirPath).loadError || 'ACCEPTED'), /disagree on owl:versionInfo/);
	const versionIriDisagreeDirPath = fixtureFrom02({ containerName: 'versionIriDisagree02', textEditByFileName: { [SHAPES_FILE_NAME]: (text) => text.replace('owl:versionInfo "0.4 draft" ;', `owl:versionInfo "0.4 draft" ;\n    owl:versionIRI <${DOCUMENT_ADDRESS_02_TEXT}/shapes/0.3> ;`) } });
	harness.match('s8_version REFUSED: the shapes file\'s owl:versionIRI names another version', String(loadOutcomeOf(versionIriDisagreeDirPath).loadError || 'ACCEPTED'), /gives version '0\.3'/);

	const descriptorText = fs.readFileSync(path.join(BUNDLE_DIR, 'parserDescriptor.ini'), 'utf8');
	const defaultSnapshotList = descriptorText.split('\n').filter((oneLine) => /^defaultSnapshot=/.test(oneLine)).map((oneLine) => oneLine.replace('defaultSnapshot=', '').trim());
	harness.equal('s8_descriptor parserDescriptor.ini pins exactly one defaultSnapshot, 02', JSON.stringify(defaultSnapshotList), JSON.stringify(['02']));

	forgeOf({ sourcePath: SNAPSHOT_02_DIR }, (forgeError, forgeResult) => {
		harness.ok('s8_forge snapshot 02 forges', !forgeError, forgeError);
		if (forgeError) {
			next('', args);
			return;
		}
		harness.equal('s8_forge role counts of the described terms equal the rdflib count committed before the forge first ran on 0.4', sortedJson(countByOf(forgeResult.nodes.filter(isSourceNode), (oneNode) => oneNode.role)), sortedJson(independentCounts02.nodeCountByRole));
		harness.equal('s8_embedText text nodes and EMBEDS_TEXT_OF edges equal the rdflib text count (committed before the declaration)', embedTextCountOf(forgeResult), expectedEmbedTextCountOf(EMBED_TEXT_COUNTS_02_PATH));
		const textNodeList = forgeResult.nodes.filter((oneNode) => oneNode.role === EMBED_TEXT_ROLE);
		harness.ok('s8_embedText every text node is root/embedText/<sha256 of its text> under EducoredmeontologyEmbedText', textNodeList.length > 0 && textNodeList.every((oneNode) => oneNode.stableId === `educoredmeontology:root/embedText/${crypto.createHash('sha256').update(oneNode.properties.text, 'utf8').digest('hex')}` && (oneNode.labels || []).indexOf('EducoredmeontologyEmbedText') !== -1), JSON.stringify(textNodeList.slice(0, 1)));
		harness.ok('s8_embedText every EMBEDS_TEXT_OF edge runs from a text node to a described term', forgeResult.edges.filter((oneEdge) => oneEdge.type === 'EMBEDS_TEXT_OF').every((oneEdge) => textNodeList.some((oneNode) => oneNode.stableId === oneEdge.fromRef.id) && !textNodeList.some((oneNode) => oneNode.stableId === oneEdge.toRef.id)), 'an edge with a wrong end');
		harness.equal('s8_forge version 0.4, self-described by the ontology', JSON.stringify([forgeResult.metadata.version, forgeResult.metadata.versionSource]), JSON.stringify(['0.4', 'spec']));
		const headerIriList = forgeResult.nodes.filter((oneNode) => oneNode.properties.rdfTypeList !== undefined && JSON.parse(oneNode.properties.rdfTypeList).indexOf(OWL_ONTOLOGY_TYPE_IRI) !== -1).map((oneNode) => oneNode.properties.termIri).sort();
		harness.equal('s8_forge the two document headers carry the addresses the Turtle states (TQ: …/ontologies/dme and …/shapes)', JSON.stringify(headerIriList), JSON.stringify([DOCUMENT_ADDRESS_02_TEXT, `${DOCUMENT_ADDRESS_02_TEXT}/shapes`]));
		harness.ok('s8_identity no stableId starts with http (D5)', forgeResult.nodes.every((oneNode) => !/^http/i.test(oneNode.stableId)), forgeResult.nodes.filter((oneNode) => /^http/i.test(oneNode.stableId)).map((oneNode) => oneNode.stableId).join(', '));
		verdictOverDouble({ forgeResult, outputName: 'clean02', snapshotPath: SNAPSHOT_02_DIR }, (verdictError, verdict) => {
			harness.ok('s8_roundTrip snapshot 02 clean: invented 0, lost 0, omitted 0 over every triple of both files', !verdictError && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0 && verdict.explicitlyOmittedTotal === 0, verdictError || verdictSummaryOf(verdict));
			const liftedGraph = cloneJson({ nodes: forgeResult.nodes, edges: forgeResult.edges });
			const liftedEdgeIndex = liftedGraph.edges.findIndex((oneEdge) => (oneEdge.properties || {}).locator === 'https://w3id.org/EDUcore/graphLiftedTo');
			harness.ok('s8_roundTrip the forge carries edc:graphLiftedTo as one REFERENCES edge', liftedEdgeIndex !== -1 && liftedGraph.edges.filter((oneEdge) => (oneEdge.properties || {}).locator === 'https://w3id.org/EDUcore/graphLiftedTo').length === 1, String(liftedEdgeIndex));
			liftedGraph.edges.splice(liftedEdgeIndex, 1);
			verdictOverDouble({ forgeResult: liftedGraph, outputName: 'twinLifted02', snapshotPath: SNAPSHOT_02_DIR }, (liftedError, liftedVerdict) => {
				harness.ok('s8_roundTrip twin observed RED: the edc:graphLiftedTo edge dropped is lost 1, invented 0', !liftedError && liftedVerdict.lostTotal === 1 && liftedVerdict.inventedTotal === 0, liftedError || verdictSummaryOf(liftedVerdict));
			const droppedPropertyGraph = cloneJson({ nodes: forgeResult.nodes, edges: forgeResult.edges });
			const templateNode = droppedPropertyGraph.nodes.find((oneNode) => oneNode.properties.viewAddressTemplate !== undefined);
			delete templateNode.properties.viewAddressTemplate;
			verdictOverDouble({ forgeResult: droppedPropertyGraph, outputName: 'twin02', snapshotPath: SNAPSHOT_02_DIR }, (twinError, twinVerdict) => {
				harness.ok('s8_roundTrip twin observed RED: a 0.4 annotation (edc:viewAddressTemplate) dropped is lost', !twinError && twinVerdict.lostTotal === 1 && twinVerdict.inventedTotal === 0, twinError || verdictSummaryOf(twinVerdict));
				next('', args);
			});
			});
		});
	});
});

// ---------------------------------------------------------------------------------------------------------------------------
// step 9 — the document's own first segment is reserved (Phase 5; design authority via NIMBLE_MANTEL 2026-12-12): a term may not take
// the first path segment of the ontology document's address after the EDUcore base ('ontologies' in 0.4, 'ontology' in 0.1), READ from
// the ontology file's header, never a written word. Since ontologyAddresses-121526 lib/edc-uri/uriScheme.json reserves 'ontologies' too, so
// that word is refused whatever the header says, and the exemption from THAT rule names exactly the two published headers (ruling 7).
// ---------------------------------------------------------------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('step 9 — a term named for the document address\'s first segment is refused (read from the header)');
	const caseList = [
		{ caseName: 'edc:ontologies in snapshot 02 (0.4: …/ontologies/dme)', containerName: 'documentSegment02', appendText: 'edc:ontologies a owl:Class .', expectedPattern: /takes 'ontologies', the first segment of the ontology document's own address <https:\/\/w3id\.org\/EDUcore\/ontologies\/dme>/ },
		{ caseName: 'edc:ontologies/zzThing in snapshot 02 (the first segment, as the address rule reads it)', containerName: 'documentSegmentPath02', appendText: '<https://w3id.org/EDUcore/ontologies/zzThing> a owl:Class .', expectedPattern: /takes 'ontologies', the first segment/ },
		{ caseName: 'edc:zzVocabularies in snapshot 02 respelled to …/zzVocabularies/dme: the word is READ from the header', containerName: 'documentSegmentRespelled02', appendText: 'edc:zzVocabularies a owl:Class .', respelledAddress: 'https://w3id.org/EDUcore/zzVocabularies/dme', expectedPattern: /takes 'zzVocabularies', the first segment of the ontology document's own address/ },
		{ caseName: 'the same respelled snapshot with no such term is admitted (the pair of the case above)', containerName: 'documentSegmentRespelledClean02', appendText: '', respelledAddress: 'https://w3id.org/EDUcore/zzVocabularies/dme', expectedPattern: /^ACCEPTED$/ },
		{ caseName: 'edc:ontologies there too: the address scheme reserves it whatever the header says (was admitted before ontologyAddresses-121526)', containerName: 'documentSegmentSchemeReserved02', appendText: 'edc:ontologies a owl:Class .', respelledAddress: 'https://w3id.org/EDUcore/zzVocabularies/dme', expectedPattern: /takes 'ontologies', a first segment the address scheme uses/ },
		{ caseName: 'EXEMPTION: a document header at another reserved address (…/layer/dme) is still refused', containerName: 'documentHeaderAtLayer02', appendText: '', respelledAddress: 'https://w3id.org/EDUcore/layer/dme', expectedPattern: /edc:layer\/dme(\/shapes)? takes 'layer', a first segment the address scheme uses/ },
		{ caseName: 'EXEMPTION: it names the two headers, not the segment (…/ontologies/zzOther is refused)', containerName: 'documentHeaderUnlisted02', appendText: '', respelledAddress: 'https://w3id.org/EDUcore/ontologies/zzOther', expectedPattern: /edc:ontologies\/zzOther(\/shapes)? takes 'ontologies', a first segment the address scheme uses/ },
	];
	const caseTaskList = new taskListPlus();
	caseList.forEach(({ caseName, containerName, appendText, respelledAddress, expectedPattern }) => caseTaskList.push((caseArgs, nextCase) => {
		const respellText = (text) => (respelledAddress === undefined ? text : text.split(DOCUMENT_ADDRESS_02_TEXT).join(respelledAddress));
		const snapshotDirPath = fixtureFrom02({ containerName, textEditByFileName: { [ONTOLOGY_FILE_NAME]: (text) => `${respellText(text)}\n${appendText}\n`, [SHAPES_FILE_NAME]: respellText } });
		forgeOf({ sourcePath: snapshotDirPath }, (forgeError) => {
			harness.match(`s9_naming ${caseName}`, String(forgeError || 'ACCEPTED'), expectedPattern);
			nextCase('', caseArgs);
		});
	}));
	pipeRunner(caseTaskList.getList(), {}, () => next('', args));
});

// ---------------------------------------------------------------------------------------------------------------------------
// step 10 — the embed-text identity and one planted fault in the source (Phase 5 embed text)
// ---------------------------------------------------------------------------------------------------------------------------
// an unshared skos:definition (edc:Meaning's; embedTextCounts-02.json lists the shared texts, and this is not one of them)
const PLANTED_DEFINITION_PREFIX_TEXT = '    skos:definition "One idea, addressed by a set of a hub\'s own elements in slots.';
taskList.push((args, next) => {
	harness.section('step 10 — embed text: the identity pattern, and one definition removed from a copy of the source');
	const stableIdRegExp = new RegExp(require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologyIdentity')).STABLE_ID_PATTERN.pattern);
	const sixtyFourHexText = crypto.createHash('sha256').update('x', 'utf8').digest('hex');
	harness.ok('s10_pattern root/embedText/<64 hex> is admitted', stableIdRegExp.test(`educoredmeontology:root/embedText/${sixtyFourHexText}`), sixtyFourHexText);
	harness.ok('s10_pattern twin REFUSED: root/embedText/<63 hex>', !stableIdRegExp.test(`educoredmeontology:root/embedText/${sixtyFourHexText.slice(1)}`), 'admitted');
	harness.ok('s10_pattern twin REFUSED: root/embedText/<64 hex, upper case>', !stableIdRegExp.test(`educoredmeontology:root/embedText/${sixtyFourHexText.toUpperCase()}`), 'admitted');
	harness.ok('s10_pattern twin REFUSED: another root under embedText/', !stableIdRegExp.test(`edc:root/embedText/${sixtyFourHexText}`), 'admitted');
	harness.ok('s10_pattern twin REFUSED: root/embedText/<a short id that starts with a letter> (no CURIE reading of the root token)', !stableIdRegExp.test('educoredmeontology:root/embedText/abc'), 'admitted');
	harness.ok('s10_pattern a term CURIE is still admitted (edc:Meaning, edc:ontologies/dme)', stableIdRegExp.test('edc:Meaning') && stableIdRegExp.test('edc:ontologies/dme'), 'refused');
	const expectedCounts = JSON.parse(fs.readFileSync(EMBED_TEXT_COUNTS_02_PATH, 'utf8'));
	let lineFoundCount = 0;
	const plantedDirPath = fixtureFrom02({ containerName: 'definitionRemoved02', textEditByFileName: { [ONTOLOGY_FILE_NAME]: (text) => text.split('\n').filter((oneLine) => { const isPlanted = oneLine.startsWith(PLANTED_DEFINITION_PREFIX_TEXT); lineFoundCount += isPlanted ? 1 : 0; return !isPlanted; }).join('\n') } });
	harness.equal('s10_planted the removed line (edc:Meaning skos:definition) was found once', lineFoundCount, 1);
	forgeOf({ sourcePath: plantedDirPath }, (forgeError, plantedResult) => {
		harness.ok('s10_planted the copy forges', !forgeError, forgeError);
		harness.equal('s10_planted one unshared definition removed: one text node and one EMBEDS_TEXT_OF edge fewer than the rdflib count', plantedResult ? embedTextCountOf(plantedResult) : 'none', JSON.stringify({ embedTextNodeCount: expectedCounts.embedTextNodeCount - 1, embedsTextOfEdgeCount: expectedCounts.embedsTextOfEdgeCount - 1 }));
		next('', args);
	});
});

// step 11 — Phase 5b: a borrowed term's stableId is the ontology's own (JOCULAR_EASEL 2026-12-12, amends D5)
// ---------------------------------------------------------------------------------------------------------------------------
// A term in the ontology's own namespace keeps its CURIE as its stableId (edc:Meaning); a term of any other vocabulary is
// educoredmeontology:borrowed/<its CURIE>, the bare CURIE rides as termCurie, and termIri is unchanged. The rule is by namespace,
// never by which ids happen to collide in some graph: the test names no other standard.
const OWN_STABLE_ID_START_TEXT = 'edc:';
const STANDARD_TOKEN_START_TEXT = 'educoredmeontology:';
const BORROWED_STABLE_ID_SCOPE_TEXT = 'educoredmeontology:borrowed/';
// one triple of a borrowed term in 0.4: skos:prefLabel's edc:graphProperty "name" (the line states two triples; only the second goes)
const PLANTED_BORROWED_TRIPLE_TEXT = ' ; edc:graphProperty "name"';
const PLANTED_BORROWED_LINE_TEXT = `skos:prefLabel      a owl:AnnotationProperty${PLANTED_BORROWED_TRIPLE_TEXT} .`;
// identityFormProblemListOf — every node breaking the rule, as text: an empty list is the rule holding
const identityFormProblemListOf = ({ nodeList, iriByPrefix }) => nodeList.reduce((problemList, oneNode) => {
	const { stableId, properties } = oneNode;
	if (!stableId.startsWith(OWN_STABLE_ID_START_TEXT) && !stableId.startsWith(STANDARD_TOKEN_START_TEXT)) {
		return problemList.concat([`${stableId}: starts with neither '${OWN_STABLE_ID_START_TEXT}' nor '${STANDARD_TOKEN_START_TEXT}'`]);
	}
	if (typeof properties.termIri !== 'string') {
		return problemList; // the root and the text nodes: no term, and their ids are checked by s8_embedText and the root rule
	}
	const curieReading = Object.keys(iriByPrefix).filter((prefixName) => properties.termIri.startsWith(iriByPrefix[prefixName]) && properties.termIri.length > iriByPrefix[prefixName].length);
	const curieText = curieReading.length === 1 ? `${curieReading[0]}:${properties.termIri.slice(iriByPrefix[curieReading[0]].length)}` : `(${curieReading.length} prefixes)`;
	const isOwnTerm = properties.termIri.startsWith(EDC_NAMESPACE_IRI);
	if (isOwnTerm && (stableId !== curieText || properties.termCurie !== undefined)) {
		return problemList.concat([`${stableId}: an own term is its CURIE ${curieText} and carries no termCurie (carries ${JSON.stringify(properties.termCurie)})`]);
	}
	if (!isOwnTerm && (stableId !== `${BORROWED_STABLE_ID_SCOPE_TEXT}${curieText}` || properties.termCurie !== curieText)) {
		return problemList.concat([`${stableId}: a borrowed term is ${BORROWED_STABLE_ID_SCOPE_TEXT}${curieText} with termCurie ${curieText} (carries ${JSON.stringify(properties.termCurie)})`]);
	}
	return problemList;
}, []);
taskList.push((args, next) => {
	harness.section('step 11 — Phase 5b: a borrowed term is educoredmeontology:borrowed/<curie>, its CURIE in termCurie');
	const identity = require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologyIdentity'));
	const stableIdRegExp = new RegExp(identity.STABLE_ID_PATTERN.pattern);
	harness.equal('s11_identity a borrowed CURIE takes the standard\'s borrowed scope', JSON.stringify(identity.borrowedStableIdOf ? identity.borrowedStableIdOf({ curie: 'skos:Concept', prefixName: 'skos', ownPrefixName: 'edc' }) : 'no borrowedStableIdOf'), JSON.stringify({ stableId: 'educoredmeontology:borrowed/skos:Concept' }));
	harness.match('s11_identity REFUSED: a borrowed term under the ontology\'s own prefix', String((identity.borrowedStableIdOf ? identity.borrowedStableIdOf({ curie: 'edc:Meaning', prefixName: 'edc', ownPrefixName: 'edc' }) : {}).problemText || 'ACCEPTED'), /ontology's own prefix 'edc:'/);
	harness.ok('s11_pattern admits educoredmeontology:borrowed/skos:Concept and dcterms:title', stableIdRegExp.test('educoredmeontology:borrowed/skos:Concept') && stableIdRegExp.test('educoredmeontology:borrowed/dcterms:title'), identity.STABLE_ID_PATTERN.pattern);
	harness.ok('s11_pattern twin REFUSED: a bare skos:Concept (the defect: another standard may own that id)', !stableIdRegExp.test('skos:Concept'), 'admitted');
	harness.ok('s11_pattern twin REFUSED: the borrowed scope over the own prefix (educoredmeontology:borrowed/edc:Meaning)', !stableIdRegExp.test('educoredmeontology:borrowed/edc:Meaning'), 'admitted');
	harness.ok('s11_pattern twin REFUSED: the borrowed scope over an http prefix', !stableIdRegExp.test('educoredmeontology:borrowed/http:x'), 'admitted');
	harness.ok('s11_pattern twin REFUSED: the withdrawn form EDUcoreDmeOntology/borrowed/skos:Concept', !stableIdRegExp.test('EDUcoreDmeOntology/borrowed/skos:Concept'), 'admitted');
	harness.ok('s11_pattern an own CURIE is still admitted (edc:Meaning, edc:ontologies/dme/shapes)', stableIdRegExp.test('edc:Meaning') && stableIdRegExp.test('edc:ontologies/dme/shapes'), 'refused');
	let loaded;
	require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologyTurtleLoader')).loadSnapshotWith({ sourceProfile: require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologySourceProfile.json')) })({ sourcePath: SNAPSHOT_02_DIR }, (loadError, loadedSnapshot) => {
		loaded = loadError ? undefined : loadedSnapshot;
	});
	const ownPrefixPlan = loaded === undefined ? {} : require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologyWalk')).graphPlanOf({ loaded: { ...loaded, iriByPrefix: { ...loaded.iriByPrefix, edc: 'https://example.org/zz/' } }, reservedFirstSegmentList: ['layer'], sourceProfile: require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologySourceProfile.json')), rootStableId: 'educoredmeontology:root', standardSource: STANDARD_SOURCE });
	harness.match('s11_guard REFUSED by name: a snapshot binding the own prefix edc: away from the own namespace', String(ownPrefixPlan.problemText || 'ACCEPTED'), /binds the ontology's own prefix 'edc:' to "https:\/\/example\.org\/zz\/"/);
	forgeOf({ sourcePath: SNAPSHOT_02_DIR }, (forgeError, forgeResult) => {
		harness.ok('s11_forge snapshot 02 forges', !forgeError && loaded !== undefined, forgeError || 'the snapshot did not load');
		if (forgeError || loaded === undefined) {
			next('', args);
			return;
		}
		const problemList = identityFormProblemListOf({ nodeList: forgeResult.nodes, iriByPrefix: loaded.iriByPrefix });
		harness.equal('s11_form every stableId starts edc: or educoredmeontology:; an own term is its CURIE, a borrowed term educoredmeontology:borrowed/<curie> with termCurie', `${problemList.length} problem(s)${problemList.length === 0 ? '' : `: ${problemList.join('; ')}`}`, '0 problem(s)');
		const borrowedNodeList = forgeResult.nodes.filter((oneNode) => typeof oneNode.properties.termIri === 'string' && !oneNode.properties.termIri.startsWith(EDC_NAMESPACE_IRI));
		harness.equal('s11_form 21 borrowed terms, every one under educoredmeontology:borrowed/ (the rule is by namespace: dcterms:, prov:, sssom:, vann: too)', JSON.stringify([borrowedNodeList.length, borrowedNodeList.filter((oneNode) => oneNode.stableId.startsWith(BORROWED_STABLE_ID_SCOPE_TEXT)).length]), JSON.stringify([21, 21]));
		// the planted fault for the record: one borrowed id written back as its bare CURIE
		const plantedNodeList = cloneJson(forgeResult.nodes);
		const plantedNode = plantedNodeList.find((oneNode) => oneNode.stableId === `${BORROWED_STABLE_ID_SCOPE_TEXT}skos:Concept`);
		if (plantedNode !== undefined) {
			plantedNode.stableId = 'skos:Concept';
		}
		const plantedProblemList = identityFormProblemListOf({ nodeList: plantedNodeList, iriByPrefix: loaded.iriByPrefix });
		harness.ok('s11_form twin observed RED: one bare skos:Concept id is one problem', plantedNode !== undefined && plantedProblemList.length === 1 && /^skos:Concept: /.test(plantedProblemList[0]), JSON.stringify(plantedProblemList));
		const ownWithCurieNodeList = cloneJson(forgeResult.nodes);
		ownWithCurieNodeList.find((oneNode) => oneNode.stableId === 'edc:Meaning').properties.termCurie = 'edc:Meaning';
		harness.ok('s11_form twin observed RED: an own term carrying termCurie is one problem', identityFormProblemListOf({ nodeList: ownWithCurieNodeList, iriByPrefix: loaded.iriByPrefix }).length === 1, 'not caught');
		// the round trip recovers the subject from termIri and the CURIE from termCurie: each is a compared statement, so each twin is RED
		const borrowedTwinList = [
			{ twinName: 'a borrowed term\'s termCurie removed is lost 1, invented 0', edit: (oneNode) => { delete oneNode.properties.termCurie; }, isRed: (verdict) => verdict.lostTotal === 1 && verdict.inventedTotal === 0 },
			{ twinName: 'a borrowed term\'s termCurie respelled is lost 1, invented 1', edit: (oneNode) => { oneNode.properties.termCurie = 'skos:Zz'; }, isRed: (verdict) => verdict.lostTotal === 1 && verdict.inventedTotal === 1 },
		];
		const borrowedTwinTaskList = new taskListPlus();
		borrowedTwinList.forEach(({ twinName, edit, isRed }) => borrowedTwinTaskList.push((twinArgs, twinNext) => {
			const changed = cloneJson({ nodes: forgeResult.nodes, edges: forgeResult.edges });
			edit(changed.nodes.find((oneNode) => oneNode.stableId === `${BORROWED_STABLE_ID_SCOPE_TEXT}skos:Concept`));
			verdictOverDouble({ forgeResult: { ...forgeResult, ...changed }, outputName: `borrowedTwin${borrowedTwinTaskList.getList().length}`, snapshotPath: SNAPSHOT_02_DIR }, (verdictError, verdict) => {
				harness.ok(`s11_roundTrip twin observed RED: ${twinName}`, !verdictError && isRed(verdict), verdictError || verdictSummaryOf(verdict));
				twinNext('', twinArgs);
			});
		}));
		// the brief's planted fault (step 4): one triple of a BORROWED term removed from a copy of 0.4, judged against the original
		borrowedTwinTaskList.push((twinArgs, twinNext) => {
			let lineFoundCount = 0;
			const plantedDirPath = fixtureFrom02({ containerName: 'borrowedTripleRemoved02', textEditByFileName: { [ONTOLOGY_FILE_NAME]: (text) => { lineFoundCount = text.split(PLANTED_BORROWED_LINE_TEXT).length - 1; return text.replace(PLANTED_BORROWED_LINE_TEXT, PLANTED_BORROWED_LINE_TEXT.replace(PLANTED_BORROWED_TRIPLE_TEXT, '')); } } });
			harness.equal('s11_planted the borrowed term\'s line (skos:prefLabel edc:graphProperty "name") was found once', lineFoundCount, 1);
			forgeOf({ sourcePath: plantedDirPath }, (plantedForgeError, plantedResult) => {
				if (plantedForgeError) {
					harness.ok('s11_planted the copy forges', false, plantedForgeError);
					twinNext('', twinArgs);
					return;
				}
				verdictOverDouble({ forgeResult: plantedResult, outputName: 'borrowedTripleRemoved02', snapshotPath: SNAPSHOT_02_DIR }, (verdictError, verdict) => {
					harness.ok('s11_planted one triple of a borrowed term removed from a copy of 0.4, judged against the original: lost 1, invented 0', !verdictError && verdict.lostTotal === 1 && verdict.inventedTotal === 0, verdictError || verdictSummaryOf(verdict));
					twinNext('', twinArgs);
				});
			});
		});
		pipeRunner(borrowedTwinTaskList.getList(), {}, (twinPipeError) => {
			if (twinPipeError) {
				harness.ok('s11_roundTrip the borrowed twins ran to the end', false, twinPipeError);
			}
			next('', args);
		});
	});
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(temporaryDirPath, { recursive: true, force: true });
	harness.report();
});
