'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readText = require('../readText');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const temporaryFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'readText-'));
const writeSample = (fileName, fileBuffer) => {
	const filePath = path.join(temporaryFolder, fileName);
	fs.writeFileSync(filePath, fileBuffer);
	return filePath;
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	const filePath = writeSample('right.txt', Buffer.from([0x61, 0xe2, 0x80, 0x94, 0x0a]));
	readText({ filePath }, (err, result) => {
		checkEqual('three bytes are one dash', [err, result], ['', { text: 'a—\n' }]);
		next('', args);
	});
});

taskList.push((args, next) => {
	const filePath = writeSample('wrong.txt', Buffer.from([0x61, 0x96, 0x62]));
	readText({ filePath }, (err) => {
		checkIncludes('a Windows dash is an error', err, 'wrong.txt is not valid UTF-8');
		next('', args);
	});
});

taskList.push((args, next) => {
	readText({ filePath: path.join(temporaryFolder, 'absent.txt') }, (err) => {
		checkIncludes('an absent file is named', err, 'absent.txt');
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(temporaryFolder, { recursive: true });
	checkEqual('the list ran to its end', err, '');
	finish();
});
