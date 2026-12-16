'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const { buildZipBuffer } = require('../lib/writeZip');
const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');

const sha256Of = (contentBuffer) => crypto.createHash('sha256').update(contentBuffer).digest('hex');

const zipOf = (zipEntryList) => {
	let answer;
	buildZipBuffer({ zipEntryList }, (err, result) => {
		answer = { err, zipBuffer: result && result.zipBuffer };
	});
	return answer;
};

const sampleEntryList = [
	{ entryPath: 'source/b.txt', contentBuffer: Buffer.from('bee '.repeat(200)) },
	{ entryPath: 'README_DOWNLOAD.md', contentBuffer: Buffer.from('# hi\n') },
	{ entryPath: 'source/é.json', contentBuffer: Buffer.from('{}') },
];

// The hash the old forge's lib/deterministic-zip.js gave for these three entries (measured 2026-12-16, both gave the
// same 358 bytes). If this moves, the new downloads can no longer be compared with the old ones byte for byte.
const OLD_WRITER_SHA256 = '087599e685a3c48342dbf10d7afd5e03c433dff33604b39d173d7575386ee149';

const sample = zipOf(sampleEntryList);
checkEqual('the sample is written', sample.err, '');
checkEqual('the same bytes as the old writer', sha256Of(sample.zipBuffer), OLD_WRITER_SHA256);
checkEqual(
	'order of the list does not matter',
	sha256Of(zipOf(sampleEntryList.slice().reverse()).zipBuffer),
	OLD_WRITER_SHA256
);

// The zip unzips with the system's own unzip, every entry tested and its content the same.
const scratchFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'writeZip-'));
const zipFilePath = path.join(scratchFolder, 'sample.zip');
fs.writeFileSync(zipFilePath, sample.zipBuffer);
checkIncludes('unzip finds no fault', execFileSync('unzip', ['-t', zipFilePath]).toString(), 'No errors detected');
execFileSync('unzip', ['-q', zipFilePath, '-d', path.join(scratchFolder, 'out')]);
sampleEntryList.forEach(({ entryPath, contentBuffer }) => {
	checkTrue(`${entryPath} comes back the same`, fs.readFileSync(path.join(scratchFolder, 'out', entryPath)).equals(contentBuffer));
});
checkIncludes('dated 1980-01-01', execFileSync('zipinfo', ['-T', zipFilePath]).toString(), '19800101.000000');
fs.rmSync(scratchFolder, { recursive: true });

const faultOf = (zipEntryList) => zipOf(zipEntryList).err;
const oneEntry = (entryPath) => [{ entryPath, contentBuffer: Buffer.from('x') }];
checkIncludes('no entries', faultOf([]), 'an empty archive is refused');
checkIncludes('no list', faultOf(undefined), 'an empty archive is refused');
checkIncludes('an absolute path', faultOf(oneEntry('/etc/x')), 'is absolute');
checkIncludes('a backslash', faultOf(oneEntry('a\\b')), 'holds a backslash');
checkIncludes('climbing out', faultOf(oneEntry('a/../../b')), "'..' part");
checkIncludes('an empty part', faultOf(oneEntry('a//b')), 'empty');
checkIncludes('a dot part', faultOf(oneEntry('./a')), "'.'");
checkIncludes('content that is text', faultOf([{ entryPath: 'a', contentBuffer: 'x' }]), 'no contentBuffer');
checkIncludes('the same path twice', faultOf([...oneEntry('a'), ...oneEntry('a')]), "'a' is there twice");

finish();
