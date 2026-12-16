'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const checkSnapshot = require('../../../frameworkLib/checkSnapshot');
const { settleVersion } = require('../lib/settleVersion');

// --------------------------------------------------
// THE VERSION, ROW BY ROW

const settle = ({ stated, located, unknownVersionAllowed = false }) => {
	const { versionFacts, warningList, faultList } = settleVersion({
		standardFacts: { standardKey: 'sample', unknownVersionAllowed },
		snapshotKey: '02',
		sourceFacts: { selfDescribedVersion: stated, sourceFiles: ['a'] },
		sourceLocation: { publishedVersion: located },
	});
	return [versionFacts.version, versionFacts.publishedVersion, versionFacts.versionSource, warningList.length, faultList.length];
};
checkEqual('stated', settle({ stated: '2', located: '2' }), ['2', '2', 'spec', 0, 0]);
checkEqual('stated, and another written down', settle({ stated: '2', located: '3' }), ['2', '2', 'spec', 1, 0]);
checkEqual('only written down', settle({ stated: null, located: '3' }), ['3', '3', 'provenance-file', 0, 0]);
checkEqual('unknown, allowed', settle({ stated: null, located: 'unknown (x)', unknownVersionAllowed: true }), ['unknown', 'unknown', 'unknown', 0, 0]);
checkEqual('unknown, not allowed', settle({ stated: null }), ['unknown', 'unknown', 'unknown', 0, 1]);

// --------------------------------------------------
// A SNAPSHOT OF TWO FILES

const snapshotPath = fs.mkdtempSync(path.join(os.tmpdir(), 'checkSnapshot-'));
const writeFile = (fileName, text) => fs.writeFileSync(path.join(snapshotPath, fileName), text);
const sumLine = (fileName, text) => `${crypto.createHash('sha256').update(text).digest('hex')}  ${fileName}\n`;

writeFile('one.txt', 'one');
writeFile('two words.txt', 'two');
writeFile('standardSourceLocation', 'upstreamUrl: https://example.org/a\nno name here\npublishedVersion:  7 \n');

const everyFile = { sourceFileName: null, extraSourceFileList: [] };
const oneFile = { sourceFileName: 'one.txt', extraSourceFileList: [] };
const sampleList = [
	{ what: 'both right', sums: sumLine('one.txt', 'one') + sumLine('two words.txt', 'two'), standardFacts: everyFile, expected: '' },
	{ what: 'one changed byte', sums: sumLine('one.txt', 'one') + sumLine('two words.txt', 'twq'), standardFacts: everyFile, expected: "two words.txt isn't the file" },
	{ what: 'a file that is not used may be wrong', sums: sumLine('one.txt', 'one') + sumLine('two words.txt', 'twq'), standardFacts: oneFile, expected: '' },
	{ what: 'a missing line', sums: sumLine('two words.txt', 'two'), standardFacts: oneFile, expected: "one.txt isn't listed" },
	{ what: 'a missing file', sums: sumLine('three.txt', 'three'), standardFacts: everyFile, expected: "three.txt can't be read" },
	{ what: 'a line cut short', sums: `${sumLine('one.txt', 'one')}abc two words.txt\n`, standardFacts: oneFile, expected: "a line that can't be read: abc two" },
	{ what: 'the location, when it is listed', sums: sumLine('one.txt', 'one') + sumLine('standardSourceLocation', 'other'), standardFacts: oneFile, expected: "standardSourceLocation isn't the file" },
];

const taskList = new taskListPlus();
sampleList.forEach(({ what, sums, standardFacts, expected }) => {
	taskList.push((args, next) => {
		writeFile('SHA256SUMS', sums);
		checkSnapshot({ standardFacts, snapshotPath }, (err, result) => {
			if (expected) {
				checkIncludes(what, err, expected);
			} else {
				checkEqual(what, [err, result && result.sourceLocation], ['', { upstreamUrl: 'https://example.org/a', publishedVersion: '7' }]);
			}
			next('', args);
		});
	});
});

pipeRunner(taskList.getList(), {}, () => {
	fs.rmSync(snapshotPath, { recursive: true });
	finish();
});
