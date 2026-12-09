'use strict';
// A stand-in suite that outlives every limit test-suiteRun.js sets (2 s, and a 4 s outer watchdog), for test-suiteRun.js.
// Deliberately NOT named test-*.js, so runAllTests never discovers it as a real suite.
// It EXITS BY ITSELF after 15 s. In the twin check the outer watchdog kills the wrapper, which orphans this process; a truly
// endless fixture leaked one immortal node process per run (found 2026-12-09: two, 17 and 18 hours old).
const SELF_EXIT_MILLISECONDS = 15000;
setInterval(() => {}, 1000);
setTimeout(() => process.exit(0), SELF_EXIT_MILLISECONDS);
