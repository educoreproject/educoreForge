'use strict';

// The synthetic sample address file in git must be what makeSyntheticSampleAddressFile makes today: made
// again into a new file (its agent taken from the committed copy), every row the manifest brings is compared
// with the committed copy by the bench test checkPublishedManifest, both ways. The one difference allowed is
// the time the store saved the manifest, inside manifestRecordJson; the rest of that record must match.
// And every hub table the website reads must have rows.

const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const Database = require('better-sqlite3');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkTrue, finish } = require('../../test/testKit');
const { makeSyntheticSample } = require('../prepareDatabase/makeSyntheticSampleAddressFile');

process.global = { xLog: { status: () => {}, result: () => {}, error: () => {} } };

const committedFilePath = path.join(__dirname, '../../test/samples/addressFile/syntheticHubSample.sqlite');
const checkerFilePath = path.join(__dirname, '../benchTests/checkPublishedManifest.js');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'syntheticSample-'));
process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));
const freshFilePath = path.join(folder, 'fresh.sqlite');

const countOf = ({ filePath, tableName }) => {
	const database = new Database(filePath, { readonly: true });
	const rowCount = database.prepare(`SELECT count(*) FROM ${tableName}`).pluck().get();
	database.close();
	return rowCount;
};

const taskList = new taskListPlus();

taskList.push((args, next) =>
	makeSyntheticSample({ addressFilePath: freshFilePath, agentsFromFilePath: committedFilePath }, (err, result) => {
		checkEqual('made again with no error', err, '');
		next(err, { ...args, manifestId: result && result.published.manifestId });
	}),
);

taskList.push((args, next) => {
	const compare = (publishedFilePath, referenceFilePath) =>
		childProcess.spawnSync(process.execPath, [
			checkerFilePath,
			`--publishedFilePath=${publishedFilePath}`,
			`--referenceFilePath=${referenceFilePath}`,
			`--manifestRefId=${args.manifestId}`,
			'--expectedBlockCount=4',
			'--expectedDecisionBlockCount=2',
		]);
	const freshAgainstCommitted = compare(freshFilePath, committedFilePath);
	const committedAgainstFresh = compare(committedFilePath, freshFilePath);
	const differenceLinesOf = (outcome) => outcome.stdout.toString().split('\n').filter((line) => line.startsWith('  '));
	const differenceLineList = [...differenceLinesOf(freshAgainstCommitted), ...differenceLinesOf(committedAgainstFresh)];
	checkEqual(
		'the committed copy is what is made today, but the time the manifest was saved',
		differenceLineList.map((line) => line.split(':')[0].trim()),
		['publishedManifests row 0', 'publishedManifests row 0'],
	);
	const recordOf = (filePath) => {
		const database = new Database(filePath, { readonly: true });
		const { createdAt, ...record } = JSON.parse(database.prepare('SELECT manifestRecordJson FROM publishedManifests').pluck().get());
		database.close();
		return { record, hasCreatedAt: createdAt !== undefined };
	};
	checkEqual('and that record matches without its time', recordOf(freshFilePath), recordOf(committedFilePath));
	checkTrue('the one difference is manifestRecordJson', differenceLineList.every((line) => line.includes('manifestRecordJson is')));
	const hubTableNameList = ['derivedHubCards', 'derivedAnswerEdges', 'derivedDeclaredCorrespondences', 'derivedAssertions', 'derivedAbstentionRecords', 'frozenVectors'];
	const emptyTableNameList = hubTableNameList.filter((tableName) => countOf({ filePath: committedFilePath, tableName }) === 0);
	checkEqual('every hub table the website reads has rows', emptyTableNameList, []);
	checkTrue('and it is under a megabyte', fs.statSync(committedFilePath).size < 1024 * 1024);
	next('', args);
});

pipeRunner(taskList.getList(), {}, (err) => finish(err));
