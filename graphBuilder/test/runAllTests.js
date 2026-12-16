'use strict';

// Runs every small test, each in a Node of its own, and prints one line for each file.
//
//     node test/runAllTests.js [part of a path]
//
// A small test is a file test-<module>.js in a folder called test.

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { runAtMost } = require('../frameworkLib/runAtMost');

const programFolder = path.join(__dirname, '..');
const skippedFolderNameList = ['node_modules', 'sourceFiles'];
const [wantedPathPart = ''] = process.argv.slice(2);

const findTestFiles = (folder) =>
	fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		const entryPath = path.join(folder, entry.name);
		if (entry.isDirectory()) {
			return skippedFolderNameList.includes(entry.name) ? [] : findTestFiles(entryPath);
		}
		return path.basename(folder) === 'test' && /^test-.*\.js$/.test(entry.name) ? [entryPath] : [];
	});

const runTestFile = (filePath, callback) => {
	execFile(process.execPath, [filePath], { cwd: programFolder }, (failure, standardOutput, errorOutput) => {
		const relativePath = path.relative(programFolder, filePath);
		const lastLine = standardOutput.trim().split('\n').pop() || 'said nothing';
		const passed = !failure;
		process.stdout.write(`${passed ? 'pass' : 'FAIL'}  ${relativePath}  ${lastLine}\n`);
		if (!passed) {
			process.stdout.write(`${errorOutput}\n`);
		}
		callback('', passed);
	});
};

const itemList = findTestFiles(programFolder)
	.filter((filePath) => filePath.includes(wantedPathPart))
	.sort();

runAtMost({ limit: os.availableParallelism(), itemList, worker: runTestFile }, (err, passedList) => {
	const failedCount = passedList.filter((passed) => !passed).length;
	process.stdout.write(`${passedList.length} test files, ${failedCount} failed\n`);
	process.exitCode = passedList.length > 0 && failedCount === 0 ? 0 : 1;
});
