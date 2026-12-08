'use strict';
// A stand-in suite that never finishes, for test-suiteRun.js. Deliberately NOT named test-*.js, so runAllTests never
// discovers it as a real suite.
setInterval(() => {}, 1000);
