'use strict';

// What the small tests share. A test file checks things one after another and then calls finish(),
// which prints one line and sets the exit code.

const assert = require('assert');
const path = require('path');

const moduleFunction = () => {
	const testName = path.basename(process.argv[1], '.js');
	const faultList = [];
	let checkCount = 0;

	const checkEqual = (what, actual, expected) => {
		checkCount += 1;
		try {
			assert.deepStrictEqual(actual, expected);
		} catch (difference) {
			faultList.push(`${what}\n${difference.message}`);
		}
	};

	const checkTrue = (what, isTrue) => checkEqual(what, !!isTrue, true);

	const checkIncludes = (what, text, part) => {
		checkCount += 1;
		if (!String(text).includes(part)) {
			faultList.push(`${what}\n  looked for: ${part}\n  in: ${text}`);
		}
	};

	const finish = () => {
		faultList.forEach((fault) => process.stderr.write(`FAULT: ${fault}\n`));
		const verdict = faultList.length === 0 ? 'pass' : `${faultList.length} FAULTS`;
		process.stdout.write(`${testName}: ${checkCount} checks, ${verdict}\n`);
		process.exitCode = faultList.length === 0 ? 0 : 1;
	};

	return { checkEqual, checkTrue, checkIncludes, finish };
};

module.exports = moduleFunction();
