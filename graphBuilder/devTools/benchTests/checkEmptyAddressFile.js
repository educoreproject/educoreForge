'use strict';

// Makes an empty address file and shows that it is the real one without rows: its schema the same text
// for text, and the website's present reader opens it.
//
//     node devTools/benchTests/checkEmptyAddressFile.js --realAddressFilePath=<copy> --websiteReaderFolder=<folder>
//
// --websiteReaderFolder is the code the website loads its reader from today (the folder that holds
// lib/uri-contract/uriContract.js). Exits with 1 if anything differs or is refused.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { makeEmptyAddressFile, openAddressFile } = require('../../frameworkLib/stores/stores');

const { values } = commandLineParser.getParameters();
const [realAddressFilePath] = values.realAddressFilePath || [];
const [websiteReaderFolder] = values.websiteReaderFolder || [];
const websiteReaderFilePath = websiteReaderFolder && path.join(websiteReaderFolder, 'lib/uri-contract/uriContract.js');
if (!realAddressFilePath || !fs.existsSync(realAddressFilePath) || !websiteReaderFilePath || !fs.existsSync(websiteReaderFilePath)) {
	process.stderr.write('give --realAddressFilePath, a copy of the real file, and --websiteReaderFolder\n');
	process.exit(1);
}

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'graphBuilderEmptyAddressFile-'));
process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));
const emptyFilePath = path.join(folder, 'empty.sqlite');

const readSchemaText = (filePath) => execFileSync('sqlite3', ['-readonly', filePath, '.schema'], { encoding: 'utf8' });
const say = (line) => process.stdout.write(`${line}\n`);

const taskList = new taskListPlus();

taskList.push((args, next) => {
	makeEmptyAddressFile({ addressFilePath: emptyFilePath, agentsFromFilePath: realAddressFilePath }, (err) => next(err, args));
});

taskList.push((args, next) => {
	const realText = readSchemaText(realAddressFilePath);
	const emptyText = readSchemaText(emptyFilePath);
	const realLineList = realText.split('\n');
	const firstDifferent = emptyText.split('\n').findIndex((line, index) => line !== realLineList[index]);
	if (realText !== emptyText) {
		next(`the schema differs, first at line ${firstDifferent + 1}: ${emptyText.split('\n')[firstDifferent]}`);
		return;
	}
	say(`schema: the same text, ${realLineList.length} lines`);
	next('', args);
});

taskList.push((args, next) => {
	openAddressFile({ addressFilePath: realAddressFilePath, accessMode: 'read' }, (err, addressFile) => {
		if (err) {
			next(`this program refuses the real file: ${err}`);
			return;
		}
		addressFile.close();
		say('this program opens the real file');
		next('', args);
	});
});

// The website's forgeAdapter does exactly this.
taskList.push((args, next) => {
	const websiteReader = require(websiteReaderFilePath);
	const opened = websiteReader.uriContractReaderFor({ uriContractFilePath: emptyFilePath });
	if (opened.error) {
		next(`the website's reader refuses it: ${opened.error}`);
		return;
	}
	const registryLoad = opened.uriContract.loadRegistry();
	if (registryLoad.error) {
		next(`the website's reader opens it, and cannot read it: ${registryLoad.error}`);
		return;
	}
	say(`the website's reader opens it and reads it: ${JSON.stringify(registryLoad).slice(0, 200)}`);
	next('', args);
});

pipeRunner(taskList.getList(), {}, (err) => {
	if (err) {
		say(`FAILED: ${err}`);
		process.exitCode = 1;
		return;
	}
	say('pass');
});
