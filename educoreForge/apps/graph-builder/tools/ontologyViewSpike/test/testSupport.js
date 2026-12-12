'use strict';

// testSupport.js — what every ontologyViewSpike test shares: the spike's config, the pinned Python, and RED TWINS.
//
// A red twin is a copy of one module with ONE planted fault (an exact text replacement that must match exactly once). The
// suite runs the same checks on the real module (all must pass) and on each twin (the named check must FAIL). A twin whose
// fault text no longer matches is refused by name, so a refactor cannot quietly blind a twin.
//
//   checksOver(modulePath) → [{ label, passed, detail }]       supplied by each suite
//   runChecksWithTwins({ harness, realModulePath, checksOver, twinList: [{ twinName, fromText, toText, expectRedLabel }] })

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SPIKE_DIRECTORY_PATH = path.join(__dirname, '..');
const rawSpikeConfig = require(path.join(SPIKE_DIRECTORY_PATH, 'spikeConfig.json'));
// the suites built before Phase 1b check ontology 0.1 and its view rule (graphViewRules.json); a suite that checks 0.2 asks
// for it by name (ontologyFilesOf)
const TEST_ONTOLOGY_VERSION = '0.1';
const ontologyFilesOf = (versionText) => rawSpikeConfig.ontologyByVersion[versionText];
const spikeConfig = Object.assign({}, rawSpikeConfig, ontologyFilesOf(TEST_ONTOLOGY_VERSION));

const scratchDirectoryPath = fs.mkdtempSync(path.join(os.tmpdir(), 'ontologyViewSpikeTest-'));

const runPython = (scriptPath, argumentList, stdinText) => {
	const ran = spawnSync(spikeConfig.pythonExecutablePath, ['-I', scriptPath].concat(argumentList), { encoding: 'utf8', maxBuffer: 1024 * 1024 * 512, input: stdinText });
	return { stdoutText: ran.stdout, stderrText: ran.stderr, exitStatus: ran.status };
};

// twinOf — a copy of realModulePath beside its siblings' names (same directory name inside scratch, so relative requires of
// a JS module are rewritten to absolute ones) with exactly one replacement
const twinOf = ({ realModulePath, twinName, fromText, toText }) => {
	const sourceText = fs.readFileSync(realModulePath, 'utf8');
	const occurrenceCount = sourceText.split(fromText).length - 1;
	if (occurrenceCount !== 1) {
		return { error: `red twin '${twinName}' REFUSED: its fault text occurs ${occurrenceCount} times in ${path.basename(realModulePath)} (must be exactly 1): ${JSON.stringify(fromText)}` };
	}
	const realDirectoryPath = path.dirname(realModulePath);
	const absoluteRequireText = sourceText
		.replace(fromText, toText)
		.replace(/require\((['"])(\.{1,2}\/[^'"]+)\1\)/g, (wholeMatch, quoteText, relativePath) => `require(${JSON.stringify(path.join(realDirectoryPath, relativePath))})`)
		.replace(/path\.join\(__dirname,/g, `path.join(${JSON.stringify(realDirectoryPath)},`);
	const twinDirectoryPath = fs.mkdtempSync(path.join(scratchDirectoryPath, `${twinName}-`));
	const twinPath = path.join(twinDirectoryPath, path.basename(realModulePath));
	fs.writeFileSync(twinPath, absoluteRequireText);
	return { twinPath };
};

const runChecksWithTwins = ({ harness, realModulePath, checksOver, twinList }) => {
	harness.section(`real module: ${path.basename(realModulePath)}`);
	checksOver(realModulePath).forEach((oneCheck) => harness.ok(oneCheck.label, oneCheck.passed, oneCheck.detail));
	harness.section(`red twins of ${path.basename(realModulePath)} (each planted fault must be caught by its named check)`);
	twinList.forEach((oneTwin) => {
		const made = twinOf({ realModulePath, ...oneTwin });
		if (made.error) {
			harness.ok(`twin ${oneTwin.twinName}`, false, made.error);
			return;
		}
		const twinCheckList = checksOver(made.twinPath);
		const namedCheck = twinCheckList.find((oneCheck) => oneCheck.label === oneTwin.expectRedLabel);
		harness.ok(`twin ${oneTwin.twinName}: '${oneTwin.expectRedLabel}' turns RED`, namedCheck !== undefined && !namedCheck.passed, namedCheck === undefined ? `no check is labelled '${oneTwin.expectRedLabel}'` : 'the check stayed green with the fault planted: it is blind to it');
	});
};

const check = (label, passed, detail) => ({ label, passed: Boolean(passed), detail: passed ? '' : detail });

module.exports = { SPIKE_DIRECTORY_PATH, spikeConfig, rawSpikeConfig, ontologyFilesOf, scratchDirectoryPath, runPython, twinOf, runChecksWithTwins, check };
