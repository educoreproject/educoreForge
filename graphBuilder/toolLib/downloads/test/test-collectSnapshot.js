'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { collectSnapshot } = require('../lib/collectSnapshot');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const rules = {
	snapshotCompanionFileNameList: ['README_PROVENANCE.md', 'SHA256SUMS', 'LICENSE'],
	snapshotExcludedPathList: [{ relativePath: 'peers', reasonText: 'kept for the record, never forged' }],
};

const scratchFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'collectSnapshot-'));
const sha256Of = (text) => crypto.createHash('sha256').update(text).digest('hex');

// A snapshot of made-up files; sumsFor names which are summed.
const makeSnapshot = ({ snapshotName, fileTextByPath, summedPathList, sumsTextByPath = {} }) => {
	const snapshotPath = path.join(scratchFolder, snapshotName);
	Object.entries(fileTextByPath).forEach(([relativePath, fileText]) => {
		fs.mkdirSync(path.dirname(path.join(snapshotPath, relativePath)), { recursive: true });
		fs.writeFileSync(path.join(snapshotPath, relativePath), fileText);
	});
	const sumsText = summedPathList.map((relativePath) => `${sha256Of(sumsTextByPath[relativePath] || fileTextByPath[relativePath])}  ${relativePath}\n`).join('');
	fs.writeFileSync(path.join(snapshotPath, 'SHA256SUMS'), sumsText);
	return snapshotPath;
};

const sound = {
	'model.json': '{"a":1}',
	'parts/more.json': '{"b":2}',
	standardSourceLocation: 'version: 1\n',
	'README_PROVENANCE.md': '# where it came from\n',
	'peers/newer.json': '{"c":3}',
	'peers/SHA256SUMS': 'whatever\n',
};
const soundSummed = ['model.json', 'parts/more.json', 'standardSourceLocation'];

const taskList = new taskListPlus();
const addCase = (snapshotPath, check) => {
	taskList.push((args, next) => {
		collectSnapshot({ snapshotPath, zipPathPrefix: 'source', rules }, (err, result) => {
			check(err, result || {});
			next('', args);
		});
	});
};

addCase(makeSnapshot({ snapshotName: 'sound', fileTextByPath: sound, summedPathList: soundSummed }), (err, result) => {
	checkEqual('a sound snapshot', err, '');
	checkEqual('checked against the sums', result.verifiedPathList, ['model.json', 'parts/more.json', 'standardSourceLocation']);
	checkEqual('shipped beside them', result.companionPathList, ['README_PROVENANCE.md', 'SHA256SUMS']);
	checkEqual(
		'left out, with the reason',
		result.excludedPathList.map(({ relativePath }) => relativePath),
		['peers/SHA256SUMS', 'peers/newer.json']
	);
	checkEqual(
		'the entries go under the prefix',
		result.zipEntryList.map(({ entryPath }) => entryPath).sort(),
		['source/README_PROVENANCE.md', 'source/SHA256SUMS', 'source/model.json', 'source/parts/more.json', 'source/standardSourceLocation']
	);
	checkEqual(
		'with the bytes on disk',
		result.zipEntryList.find(({ entryPath }) => entryPath === 'source/model.json').contentBuffer.toString(),
		'{"a":1}'
	);
	checkEqual('and the sum of the sums file', result.sumsFileSha256.length, 64);
});

addCase(
	makeSnapshot({ snapshotName: 'stray', fileTextByPath: { ...sound, 'notes.txt': 'mine' }, summedPathList: soundSummed }),
	(err) => {
		checkIncludes('a file nobody listed is refused', err, 'notes.txt is neither in SHA256SUMS nor a companion');
	}
);

addCase(
	makeSnapshot({ snapshotName: 'changed', fileTextByPath: sound, summedPathList: soundSummed, sumsTextByPath: { 'model.json': 'other' } }),
	(err) => {
		checkIncludes('a changed file is refused', err, "model.json isn't the file its checksum was taken of");
	}
);

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(scratchFolder, { recursive: true });
	finish(err);
});
