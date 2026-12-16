'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { readSourceUrlRecord } = require('../lib/sourceUrlRecord');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const scratchFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'sourceUrlRecord-'));
const taskList = new taskListPlus();

const addCase = (caseName, locationText, check) => {
	taskList.push((args, next) => {
		const snapshotPath = path.join(scratchFolder, caseName);
		fs.mkdirSync(snapshotPath);
		if (locationText !== null) {
			fs.writeFileSync(path.join(snapshotPath, 'standardSourceLocation'), locationText);
		}
		readSourceUrlRecord({ snapshotPath }, (err, result) => {
			check(err, result || {});
			next('', args);
		});
	});
};

const whole = [
	'version: 2.0',
	'sourceUrl: https://example.org/x.json',
	'sourceUrlRelation: downloadedFrom',
	'sourceUrlVerification: 2026-12-16, compared byte for byte',
].join('\n');

addCase('nothing recorded', 'version: 2.0\n', (err, { sourceUrlRecord }) => {
	checkEqual('no lines is an answer', err, '');
	checkEqual('and every field is null', [sourceUrlRecord.sourceUrl, sourceUrlRecord.sourceUrlRelationText], [null, null]);
});
addCase('whole', whole, (err, { sourceUrlRecord }) => {
	checkEqual('a whole record', err, '');
	checkEqual('says its relation in words', sourceUrlRecord.sourceUrlRelationText, 'Downloaded from');
	checkEqual('and has no page', sourceUrlRecord.sourceUrlPage, null);
});
addCase('half', 'sourceUrl: https://example.org/x.json\n', (err) => {
	checkIncludes('half a record', err, 'but not sourceUrlRelation, sourceUrlVerification');
});
addCase('twice', `${whole}\nsourceUrl: https://example.org/y.json`, (err) => {
	checkIncludes('a line twice', err, "'sourceUrl' twice");
});
addCase('unknown line', `${whole}\nsourceUrlColour: blue`, (err) => {
	checkIncludes('a line nobody knows', err, "an unknown line 'sourceUrlColour'");
});
addCase('unknown relation', whole.replace('downloadedFrom', 'foundOn'), (err) => {
	checkIncludes('a relation nobody knows', err, "names the relation 'foundOn'");
});
addCase('needs a note', whole.replace('downloadedFrom', 'derivedFrom'), (err) => {
	checkIncludes('derivedFrom needs its note', err, 'but not sourceUrlNote');
});
addCase('not an address', whole.replace('https://example.org/x.json', 'example.org, roughly'), (err) => {
	checkIncludes('an address that is not one', err, 'is not one https:// address');
});
addCase('no file', null, (err) => {
	checkIncludes('a snapshot without the file', err, 'every snapshot has a standardSourceLocation');
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(scratchFolder, { recursive: true });
	finish(err);
});
