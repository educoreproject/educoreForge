#!/usr/bin/env node
'use strict';

// test-readerAgainstRdflib.js — the shared Turtle reader (lib/turtle-reader) against rdflib, TRIPLE BY TRIPLE, over every file of every
// snapshot this forge holds (educoreOntologyForge Phase 5, step one; NIMBLE_MANTEL's addition A: "zero only-in-either"). Phase 2 proved the
// reader on its own fixtures (the 0.1 text); this suite carries that proof to each snapshot the forge reads, 0.4 included. The rdflib side is
// test/independentCount/compareReaderWithRdflib.py (rdflib shares no code with the reader). rdflib comes from lib/rdf-independent-check's
// ensureEnvironment; when it cannot be had the verdict is UNMEASURED and the suite FAILS, never passes.
// Two twins: one triple dropped from the reader's restatement goes NOT IDENTICAL; every blank-node label renamed stays IDENTICAL.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the shared Turtle reader's triples against rdflib's, for each file of each EDUcoreDmeOntology snapshot
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 every file IDENTICAL and every twin as expected;  1 otherwise, including UNMEASURED.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();

const BUNDLE_DIR = path.join(__dirname, '..');
const TREE_ROOT = path.join(BUNDLE_DIR, '..', '..');
const reader = require(path.join(TREE_ROOT, 'lib', 'turtle-reader', 'turtle-reader'));
const rdfIndependentCheck = require(path.join(TREE_ROOT, 'lib', 'rdf-independent-check', 'rdf-independent-check'))();
const sourceProfile = require(path.join(BUNDLE_DIR, 'lib', 'educoredmeontologySourceProfile.json'));
const SNAPSHOT_CONTAINER_DIR = path.join(BUNDLE_DIR, 'assets', 'standardSourceData');
const COMPARE_SCRIPT_PATH = path.join(__dirname, 'independentCount', 'compareReaderWithRdflib.py');
const SCRATCH_DIR_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'readerAgainstRdflib-'));
const COMPARE_TIMEOUT_MS = 120000;

// compareOf — callback('', { verdictText, comparison | unmeasuredReason })
const compareOf = ({ turtlePath, nTriplesLineList, scratchName }, callback) => {
	rdfIndependentCheck.ensureEnvironment((environmentError, environment) => {
		if (environmentError) {
			callback('', { verdictText: 'UNMEASURED', unmeasuredReason: String(environmentError) });
			return;
		}
		const nTriplesPath = path.join(SCRATCH_DIR_PATH, `${scratchName}.nt`);
		fs.writeFileSync(nTriplesPath, nTriplesLineList.join('\n') + '\n');
		execFile(environment.pythonPath, ['-I', COMPARE_SCRIPT_PATH, turtlePath, nTriplesPath], { timeout: COMPARE_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (runError, stdoutText, stderrText) => {
			if (runError) {
				callback('', { verdictText: 'UNMEASURED', unmeasuredReason: `${runError.message} ${String(stderrText).slice(0, 300)}` });
				return;
			}
			const comparison = JSON.parse(stdoutText);
			const isIdentical = comparison.rdflibTripleCount === comparison.readerTripleCount && comparison.inRdflibNotReaderCount === 0 && comparison.inReaderNotRdflibCount === 0;
			callback('', { verdictText: isIdentical ? 'IDENTICAL' : 'NOT IDENTICAL', comparison });
		});
	});
};
const summaryOf = ({ verdictText, comparison, unmeasuredReason }) => (comparison
	? `${verdictText}: rdflib ${comparison.rdflibTripleCount}, reader ${comparison.readerTripleCount}, in both ${comparison.inBothCount}, only rdflib ${comparison.inRdflibNotReaderCount}, only reader ${comparison.inReaderNotRdflibCount} ${JSON.stringify(comparison.inRdflibNotReaderSampleList.concat(comparison.inReaderNotRdflibSampleList))}`
	: `${verdictText}: ${unmeasuredReason}`);

const snapshotNameList = fs.readdirSync(SNAPSHOT_CONTAINER_DIR).filter((oneName) => fs.statSync(path.join(SNAPSHOT_CONTAINER_DIR, oneName)).isDirectory()).sort();
const taskList = new taskListPlus();
taskList.push((args, next) => {
	harness.section('the snapshots this forge holds');
	harness.ok('01 and 02 are both present (a vanished snapshot would shrink this proof silently)', ['01', '02'].every((oneName) => snapshotNameList.indexOf(oneName) !== -1), JSON.stringify(snapshotNameList));
	next('', args);
});
snapshotNameList.forEach((snapshotName) => sourceProfile.sourceFileNameList.forEach((fileName) => taskList.push((args, next) => {
	harness.section(`snapshot ${snapshotName} ${fileName}: the reader against rdflib, triple by triple`);
	const turtlePath = path.join(SNAPSHOT_CONTAINER_DIR, snapshotName, fileName);
	const readResult = reader.readTurtleText({ turtleText: fs.readFileSync(turtlePath, 'utf8'), sourceFileName: fileName });
	if (readResult.refusalText !== undefined) {
		harness.ok(`${snapshotName}/${fileName} the reader reads it`, false, readResult.refusalText);
		next('', args);
		return;
	}
	const nTriplesLineList = readResult.tripleList.map(reader.nTriplesLineFor);
	harness.equal(`${snapshotName}/${fileName} the reader states no triple twice`, new Set(nTriplesLineList).size, nTriplesLineList.length);
	compareOf({ turtlePath, nTriplesLineList, scratchName: `${snapshotName}-${fileName}` }, (compareError, verdict) => {
		harness.ok(`${snapshotName}/${fileName} IDENTICAL: zero triples only in either`, verdict.verdictText === 'IDENTICAL', summaryOf(verdict));
		console.log(`  ${snapshotName}/${fileName} ${summaryOf(verdict)}`);
		next('', { ...args, [`${snapshotName}/${fileName}`]: nTriplesLineList });
	});
})));
taskList.push((args, next) => {
	harness.section('twins over snapshot 02 educoreOntology.ttl');
	const turtlePath = path.join(SNAPSHOT_CONTAINER_DIR, '02', 'educoreOntology.ttl');
	const lineList = args['02/educoreOntology.ttl'] || [];
	compareOf({ turtlePath, nTriplesLineList: lineList.slice(1), scratchName: 'twinDropped' }, (droppedError, droppedVerdict) => {
		harness.ok('twin RED: one triple dropped from the restatement is NOT IDENTICAL (only rdflib 1)', droppedVerdict.verdictText === 'NOT IDENTICAL' && droppedVerdict.comparison.inRdflibNotReaderCount === 1, summaryOf(droppedVerdict));
		const relabelledList = lineList.map((oneLine) => oneLine.replace(/_:([A-Za-z0-9]+)/g, '_:zzRelabelled$1'));
		compareOf({ turtlePath, nTriplesLineList: relabelledList, scratchName: 'twinRelabelled' }, (relabelError, relabelVerdict) => {
			harness.ok('twin GREEN: every blank-node label renamed stays IDENTICAL (the comparison is label-free)', relabelledList.some((oneLine) => oneLine.indexOf('_:zzRelabelled') !== -1) && relabelVerdict.verdictText === 'IDENTICAL', summaryOf(relabelVerdict));
			next('', args);
		});
	});
});
pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(SCRATCH_DIR_PATH, { recursive: true, force: true });
	harness.report();
});
