'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openResultFolder } = require('../lib/resultFolder');
const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');

const statusList = [];
process.global = { xLog: { status: (text) => statusList.push(text) } };

const promotionResultFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'resultFolder-'));
const settings = { promotion: { promotionResultFolder } };
const newGraphName = 'DEMO_pets';
const namedPath = path.join(promotionResultFolder, newGraphName);
const readText = (...partList) => fs.readFileSync(path.join(...partList), 'utf8');

const taskList = new taskListPlus();
const open = (args, next) => {
	openResultFolder({ settings, newGraphName }, (err, resultFolder) => next(err, { ...args, resultFolder }));
};

// --------------------------------------------------
// A TRY THAT FAILS

taskList.push(open);
taskList.push((args, next) => {
	args.resultFolder.finish({ promotionCheck: { passed: false } }, (err, { resultFolderPath }) => {
		checkIncludes('a failed try', resultFolderPath, path.join(promotionResultFolder, 'refused', `${newGraphName}-`));
		checkEqual('does not take the name', fs.existsSync(namedPath), false);
		next(err, args);
	});
});

// --------------------------------------------------
// ONE THAT PASSES

taskList.push(open);
taskList.push((args, next) => {
	const graphStatementByKey = new Map([['b', { valueText: '1' }], ['a', {}]]);
	const rebuiltFileList = [{ fileName: 'pets.txt', text: 'rebuilt' }];
	args.resultFolder.writeRoundTrip({ subjectKey: 'pets:notes', verdict: { lostTotal: 0 }, graphStatementByKey, rebuiltFileList }, (err) => next(err, args));
});
taskList.push((args, next) => {
	args.resultFolder.finish({ promotionCheck: { passed: true } }, (err, finished) => {
		const { checkFilePath, checkFileSha256 } = finished;
		const roundTripPath = path.join(namedPath, 'roundTrip', 'pets:notes');
		checkEqual('it has the name', checkFilePath, path.join(namedPath, 'promotionCheck.json'));
		checkEqual('the file', JSON.parse(readText(checkFilePath)), { passed: true });
		checkTrue('its checksum', /^[0-9a-f]{64}$/.test(checkFileSha256));
		checkEqual('the statements, sorted', readText(roundTripPath, 'graphStatements.jsonl'), '{"statementKey":"a"}\n{"statementKey":"b","valueText":"1"}\n');
		checkEqual('the verdict', JSON.parse(readText(roundTripPath, 'roundTripVerdict.json')), { lostTotal: 0 });
		checkEqual('the rebuilt file', readText(roundTripPath, 'rebuiltSource', 'pets.txt'), 'rebuilt');
		next(err, args);
	});
});
taskList.push((args, next) => {
	openResultFolder({ settings, newGraphName }, (err) => {
		checkIncludes('a gold that is gone keeps its folder', err, `Move it away first: ${namedPath}`);
		next('', args);
	});
});
// of a graph that may be torn down, it is moved aside
taskList.push((args, next) => {
	const leftoverPath = path.join(promotionResultFolder, 'leftoverTest');
	const ownSettings = { promotion: { promotionResultFolder: leftoverPath } };
	fs.mkdirSync(path.join(leftoverPath, newGraphName), { recursive: true });
	openResultFolder({ settings: ownSettings, newGraphName, mayMoveLeftover: true }, (err) => {
		checkEqual('the leftover no longer has the name', fs.readdirSync(leftoverPath), ['refused']);
		checkIncludes('it is kept', fs.readdirSync(path.join(leftoverPath, 'refused')).join(), 'DEMO_pets-leftover-');
		checkIncludes('and the person is told', statusList.join(), 'DEMO_pets-leftover-');
		next(err, args);
	});
});

taskList.push((args, next) => {
	args.resultFolder.giveNameBack((err) => {
		checkEqual('the name is free again', fs.existsSync(namedPath), false);
		checkEqual('and both tries are kept', fs.readdirSync(path.join(promotionResultFolder, 'refused')).length, 2);
		next(err, args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(promotionResultFolder, { recursive: true });
	finish(err);
});
