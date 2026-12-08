'use strict';

// suiteRun.js — run ONE suite as its own process, with a time limit (QUIXOTIC_ARMCHAIR, 2026-12-08, TQ go).
//
// WHY A TIME LIMIT: on 2026-11-24 the full suite sat for two days behind one suite whose Node process deadlocked while
// exiting (test-hubLiteralCensus's helper; stack sample WorkerThreadsTaskRunner::Shutdown). spawnSync waited forever, and
// nothing said so. The parent now kills the child itself: an in-process timer cannot help a process stuck below JavaScript.
// SIGKILL, not SIGTERM, because a process wedged in its own shutdown may never act on a polite signal.
//
// A timed-out suite is a FAIL by name and is NEVER re-run (a re-run would only spend the limit twice). A suite killed by a
// crash SIGNAL (SIGSEGV, SIGBUS, SIGILL) gave no verdict: Node itself crashed (test-bgEts, exit 139 under full-suite load,
// DEVLOG-R5). That suite is run ONCE more and the crash is reported by name either way; a second crash is a FAIL.
//
// Known limit: SIGKILL ends the suite's own process only. Anything it started (a Docker container, a grandchild process)
// outlives it; the full-suite wrapper's before/after container census is what makes such a leftover visible.
//
// suiteTimeoutMinutesFrom({ givenValue, defaultMinutes }) -> { refusalText, suiteTimeoutMinutes }
// runOneSuite({ suitePath, childArgList, cwd, suiteTimeoutMinutes, stdio }) ->
//   { ok, status, timedOut, elapsedSeconds, crashNote }   status: exit code, or the signal name when killed

const { spawnSync } = require('child_process');

const CRASH_SIGNAL_LIST = ['SIGSEGV', 'SIGBUS', 'SIGILL'];
const TIMEOUT_KILL_SIGNAL = 'SIGKILL';

// absent → the documented default; present → a positive number, or a refusal naming what was given
const suiteTimeoutMinutesFrom = ({ givenValue, defaultMinutes }) => {
	if (givenValue === undefined) {
		return { refusalText: '', suiteTimeoutMinutes: defaultMinutes };
	}
	const suiteTimeoutMinutes = Number(givenValue);
	if (!Number.isFinite(suiteTimeoutMinutes) || suiteTimeoutMinutes <= 0) {
		return { refusalText: `--suiteTimeoutMinutes must be a positive number of minutes; given '${givenValue}'`, suiteTimeoutMinutes: undefined };
	}
	return { refusalText: '', suiteTimeoutMinutes };
};

const spawnOnce = ({ suitePath, childArgList, cwd, suiteTimeoutMinutes, stdio }) => {
	const startedAt = Date.now();
	const spawnResult = spawnSync(process.execPath, [suitePath, ...childArgList], {
		encoding: 'utf8',
		cwd,
		stdio,
		timeout: Math.round(suiteTimeoutMinutes * 60 * 1000),
		killSignal: TIMEOUT_KILL_SIGNAL,
	});
	const elapsedSeconds = Math.round((Date.now() - startedAt) / 1000);
	// spawnSync reports its own kill as error.code ETIMEDOUT (code fact, Node child_process docs)
	const timedOut = Boolean(spawnResult.error && spawnResult.error.code === 'ETIMEDOUT');
	return { spawnResult, elapsedSeconds, timedOut };
};

const runOneSuite = ({ suitePath, childArgList = [], cwd, suiteTimeoutMinutes, stdio = 'inherit' }) => {
	const firstRun = spawnOnce({ suitePath, childArgList, cwd, suiteTimeoutMinutes, stdio });
	if (firstRun.timedOut) {
		return { ok: false, status: TIMEOUT_KILL_SIGNAL, timedOut: true, elapsedSeconds: firstRun.elapsedSeconds, crashNote: '' };
	}
	if (!CRASH_SIGNAL_LIST.includes(firstRun.spawnResult.signal)) {
		return { ok: firstRun.spawnResult.status === 0, status: firstRun.spawnResult.status, timedOut: false, elapsedSeconds: firstRun.elapsedSeconds, crashNote: '' };
	}
	const secondRun = spawnOnce({ suitePath, childArgList, cwd, suiteTimeoutMinutes, stdio });
	const secondOutcome = secondRun.timedOut ? 'timed out' : secondRun.spawnResult.signal ? `crashed ${secondRun.spawnResult.signal}` : `exit ${secondRun.spawnResult.status}`;
	return {
		ok: !secondRun.timedOut && secondRun.spawnResult.status === 0,
		status: secondRun.timedOut ? TIMEOUT_KILL_SIGNAL : secondRun.spawnResult.signal || secondRun.spawnResult.status,
		timedOut: secondRun.timedOut,
		elapsedSeconds: firstRun.elapsedSeconds + secondRun.elapsedSeconds,
		crashNote: `crashed ${firstRun.spawnResult.signal} once, re-run ${secondOutcome}`,
	};
};

module.exports = { suiteTimeoutMinutesFrom, runOneSuite, CRASH_SIGNAL_LIST, TIMEOUT_KILL_SIGNAL };
