#!/usr/bin/env node
'use strict';

// test-suiteRun.js — runAllTests' per-suite time limit (testLib/suiteRun.js; QUIXOTIC_ARMCHAIR, 2026-12-08, TQ go).
//   a: a suite that never ends is killed at its limit and reported TIMED OUT, with the kill signal, near the limit's time
//   b: a passing suite and a failing suite still report exactly as before (ok / exit status), well inside the limit
//   c: --suiteTimeoutMinutes: absent → the default; a bad value is refused by name; a fraction is accepted
//   d: the RUNNER itself, given a bad --suiteTimeoutMinutes, exits 1 naming the option, before running any suite
//   TWIN for a: the same never-ending suite under a limit too long to reach in the observation window is NOT reported
//   timed out (it is still running when the outer watchdog ends it) — proving a's verdict comes from the limit, not luck.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- runAllTests kills a suite that runs past its time limit and reports it TIMED OUT

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

DESCRIPTION
     Runs three stand-in suites (test/testLib/suiteRunFixtures/, deliberately not named test-*.js so the full run never
     picks them up) through the same runOneSuite the runner uses, checks the option parsing, and runs the runner once
     with a bad option. Takes about ten seconds.

EXIT STATUS
     0 every check passed;  1 otherwise.
`;

require('./testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('./testLib/harness')(moduleName);

const path = require('path');
const { spawnSync } = require('child_process');
const { suiteTimeoutMinutesFrom, runOneSuite, TIMEOUT_KILL_SIGNAL } = require('./testLib/suiteRun');

const FIXTURE_DIR = path.join(__dirname, 'testLib', 'suiteRunFixtures');
const TREE_ROOT = path.join(__dirname, '..');
const fixture = (name) => path.join(FIXTURE_DIR, name);
const SHORT_LIMIT_MINUTES = 2 / 60; // two seconds

harness.section('a — a never-ending suite is killed at its limit and reported TIMED OUT');
const endless = runOneSuite({ suitePath: fixture('neverEndingSuite.js'), cwd: TREE_ROOT, suiteTimeoutMinutes: SHORT_LIMIT_MINUTES, stdio: 'ignore' });
harness.equal('a: timedOut', endless.timedOut, true);
harness.equal('a: not ok', endless.ok, false);
harness.equal(`a: status names the kill signal (${TIMEOUT_KILL_SIGNAL})`, endless.status, TIMEOUT_KILL_SIGNAL);
harness.ok('a: ended near its two-second limit (under 10 s)', endless.elapsedSeconds < 10, `${endless.elapsedSeconds}s`);
harness.equal('a: not treated as a crash (no re-run)', endless.crashNote, '');

harness.section('TWIN for a — without a reachable limit the same suite is NOT reported timed out');
// an outer watchdog (spawnSync's own timeout on a wrapper process) ends the observation after 4 s; the inner limit of
// 60 minutes is never reached, so the inner runOneSuite never returns a timedOut verdict: the wrapper prints nothing.
const twinScript = `const { runOneSuite } = require(${JSON.stringify(path.join(__dirname, 'testLib', 'suiteRun'))});
const r = runOneSuite({ suitePath: ${JSON.stringify(fixture('neverEndingSuite.js'))}, cwd: ${JSON.stringify(TREE_ROOT)}, suiteTimeoutMinutes: 60, stdio: 'ignore' });
process.stdout.write(JSON.stringify(r));`;
const twinRun = spawnSync(process.execPath, ['-e', twinScript], { encoding: 'utf8', timeout: 4000, killSignal: 'SIGKILL' });
harness.equal('twin: the 60-minute limit was not reached in 4 s (no verdict written)', twinRun.stdout, '');
harness.equal('twin: the observation was ended by the outer watchdog', twinRun.error && twinRun.error.code, 'ETIMEDOUT');

harness.section('b — passing and failing suites report as before');
const passing = runOneSuite({ suitePath: fixture('passingSuite.js'), cwd: TREE_ROOT, suiteTimeoutMinutes: SHORT_LIMIT_MINUTES, stdio: 'ignore' });
harness.equal('b: passing suite ok', passing.ok, true);
harness.equal('b: passing suite status 0', passing.status, 0);
harness.equal('b: passing suite not timed out', passing.timedOut, false);
const failing = runOneSuite({ suitePath: fixture('failingSuite.js'), cwd: TREE_ROOT, suiteTimeoutMinutes: SHORT_LIMIT_MINUTES, stdio: 'ignore' });
harness.equal('b: failing suite not ok', failing.ok, false);
harness.equal('b: failing suite status 3', failing.status, 3);
harness.equal('b: failing suite not timed out', failing.timedOut, false);

harness.section('c — --suiteTimeoutMinutes parsing');
harness.equal('c: absent gives the default', suiteTimeoutMinutesFrom({ givenValue: undefined, defaultMinutes: 30 }).suiteTimeoutMinutes, 30);
harness.equal('c: a fraction is accepted', suiteTimeoutMinutesFrom({ givenValue: '0.5', defaultMinutes: 30 }).suiteTimeoutMinutes, 0.5);
['abc', '0', '-5', ''].forEach((badValue) => {
	const choice = suiteTimeoutMinutesFrom({ givenValue: badValue, defaultMinutes: 30 });
	harness.ok(`c: '${badValue}' is refused by name`, /--suiteTimeoutMinutes/.test(choice.refusalText) && choice.suiteTimeoutMinutes === undefined, choice.refusalText);
});

harness.section('d — the runner refuses a bad --suiteTimeoutMinutes before running anything');
const runnerRun = spawnSync(process.execPath, [path.join(__dirname, 'runAllTests.js'), '--suiteTimeoutMinutes=abc', '-noColor'], { encoding: 'utf8', cwd: TREE_ROOT, timeout: 60000 });
harness.equal('d: exit 1', runnerRun.status, 1);
harness.ok('d: the refusal names the option and the value', /--suiteTimeoutMinutes must be a positive number of minutes; given 'abc'/.test(`${runnerRun.stdout}${runnerRun.stderr}`), `${runnerRun.stdout}${runnerRun.stderr}`.slice(0, 300));
harness.ok('d: no suite was run', !/suite\(s\) passed/.test(`${runnerRun.stdout}${runnerRun.stderr}`));

harness.report();
