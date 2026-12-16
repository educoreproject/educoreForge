'use strict';

// The last part starts this file again as a program of its own, whose output is a pipe.

const { execFile } = require('child_process');

const { printResult } = require('../lib/printResult');

const bigResult = { text: 'x'.repeat(1024 * 1024) };

const printBigResult = () =>
	printResult({ result: bigResult, resultForm: 'json', outputStream: process.stdout }, () => process.exit(0));

const runChecks = () => {
	const { checkEqual, finish } = require('../../../test/testKit');

	const result = {
		manifestId: '0123456789abcdef'.repeat(4),
		graph: { graphName: 'DEV_a', nodeCount: 3 },
		blockList: [{ subject: 'a', size: 1, requires: ['x'] }, { subject: 'bcdefghi', size: 2 }],
		memberList: [{ subject: 'a', description: 'again a' }],
		leftOutList: ['c'],
	};
	const expectedText = `manifestId: 01234567
graph:
    graphName: DEV_a
    nodeCount: 3
blockList: 2
    subject   size  requires
    a         1     (1)
    bcdefghi  2     -
memberList: 1
    subject
    a
leftOutList: 1
    c
`;
	const writtenList = [];
	const outputStream = {
		write: (text, callback) => {
			writtenList.push(text);
			callback();
		},
	};
	printResult({ result, resultForm: 'text', outputStream }, () => checkEqual('for a person', writtenList[0], expectedText));
	printResult({ result, resultForm: 'json', outputStream }, () =>
		checkEqual('for a program', JSON.parse(writtenList[1]), result),
	);

	execFile(process.execPath, [__filename, 'printBigResult'], { maxBuffer: 1024 * 1024 * 4 }, (err, outputText) => {
		checkEqual('a megabyte through a pipe', [err, outputText.length], [null, JSON.stringify(bigResult, null, '\t').length + 1]);
		finish();
	});
};

(process.argv[2] === 'printBigResult' ? printBigResult : runChecks)();
