'use strict';

// A small run of each publishing bench, so that a change to the code a bench reads can't break it silently
// (review 2, finding 1: checkDerivedRows crashed on a commit whose suite was green). The data is the synthetic
// sample, made again into a new working database and address file. Each bench must pass on it, and each
// planted fault must make it fail. The benches that need the gold, a graph or another program's code are not here.

const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const Database = require('better-sqlite3');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, finish } = require('../../test/testKit');
const { makeSyntheticSample } = require('../prepareDatabase/makeSyntheticSampleAddressFile');
const { writeSssomStandIn } = require('./lib/writeSssomStandIn');

process.global = { xLog: { status: () => {}, result: () => {}, error: () => {} } };

const benchFolder = path.join(__dirname, '..', 'benchTests');
const committedFilePath = path.join(__dirname, '../../test/samples/addressFile/syntheticHubSample.sqlite');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'benchSmoke-'));
process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));
const addressFilePath = path.join(folder, 'published.sqlite');

// The exit code and the last line a bench printed.
const runBench = (benchName, argumentList) => {
	const outcome = childProcess.spawnSync(process.execPath, [path.join(benchFolder, benchName), ...argumentList]);
	const lineList = `${outcome.stdout}${outcome.stderr}`.trim().split('\n');
	return { status: outcome.status, lastLine: lineList[lineList.length - 1] };
};

const taskList = new taskListPlus();

taskList.push((args, next) =>
	makeSyntheticSample({ addressFilePath, agentsFromFilePath: committedFilePath, sssomProgram: writeSssomStandIn({ folder }) }, (err, result) => {
		next(err, { ...args, manifestId: result && result.published.manifestId, databaseFilePath: result && result.databaseFilePath });
	}),
);

taskList.push((args, next) => {
	const derivedRowArgumentList = [
		`--databaseFilePath=${args.databaseFilePath}`,
		`--addressFilePath=${addressFilePath}`,
		`--manifestRefId=${args.manifestId}`,
		'--expectedBlockCount=4',
		'--expectedDecisionBlockCount=2',
	];
	checkEqual('checkDerivedRows passes', runBench('checkDerivedRows.js', derivedRowArgumentList), { status: 0, lastLine: 'pass' });
	['definitionLetter', 'missingRow', 'swappedColumns', 'missingIndexedLine', 'forgottenCitation'].forEach((faultName) =>
		checkEqual(`checkDerivedRows fails on ${faultName}`, runBench('checkDerivedRows.js', [...derivedRowArgumentList, `--plantFault=${faultName}`]), { status: 1, lastLine: 'FAILED' }),
	);

	const publishedArgumentList = (publishedFilePath) => [
		`--publishedFilePath=${publishedFilePath}`,
		`--referenceFilePath=${committedFilePath}`,
		`--manifestRefId=${args.manifestId}`,
		'--expectedBlockCount=4',
		'--expectedDecisionBlockCount=2',
		'-manifestRowsOnly',
	];
	['definitionLetter', 'missingVector', 'missingDecisionBlock', 'missingIndexedLine', 'swappedColumns'].forEach((faultName) => {
		const plantedFilePath = path.join(folder, `${faultName}.sqlite`);
		fs.copyFileSync(addressFilePath, plantedFilePath);
		const planted = runBench('plantPublishedFault.js', [`--addressFilePath=${plantedFilePath}`, `--fault=${faultName}`]);
		checkEqual(`plantPublishedFault plants ${faultName}`, planted.status, 0);
		const checked = runBench('checkPublishedManifest.js', [...publishedArgumentList(plantedFilePath).slice(0, 1), `--referenceFilePath=${addressFilePath}`, ...publishedArgumentList(plantedFilePath).slice(2)]);
		checkEqual(`checkPublishedManifest fails on ${faultName}`, checked, { status: 1, lastLine: 'FAILED' });
	});
	checkEqual(
		'checkPublishedManifest passes on the file against itself',
		runBench('checkPublishedManifest.js', [`--publishedFilePath=${addressFilePath}`, `--referenceFilePath=${addressFilePath}`, ...publishedArgumentList(addressFilePath).slice(2)]).status,
		0,
	);
	checkEqual('checkAssertionAddresses passes', runBench('checkAssertionAddresses.js', [`--addressFilePath=${addressFilePath}`]).status, 0);

	const layerArgumentList = [`--addressFilePath=${addressFilePath}`, '--expectedVersionCount=2'];
	checkEqual('checkLayerRows passes', runBench('checkLayerRows.js', layerArgumentList), { status: 0, lastLine: 'pass' });
	checkEqual('checkLayerRows fails on a version count that is wrong', runBench('checkLayerRows.js', [layerArgumentList[0], '--expectedVersionCount=3']), { status: 1, lastLine: 'FAILED' });
	['countOff', 'addressLetter', 'missingRow', 'swappedOrder'].forEach((faultName) =>
		checkEqual(`checkLayerRows fails on ${faultName}`, runBench('checkLayerRows.js', [...layerArgumentList, `--plantFault=${faultName}`]), { status: 1, lastLine: 'FAILED' }),
	);
	const layerCompareList = [`--publishedFilePath=${addressFilePath}`, `--referenceFilePath=${committedFilePath}`, '--layerNameList=toy-rater,tableJudge-cfg-5b87377a7ee7', '--leftOutColumnList=sssomPath', '-layerRowsOnly'];
	checkEqual('checkPublishedLayer passes against the committed copy', runBench('checkPublishedLayer.js', layerCompareList), { status: 0, lastLine: 'pass' });
	['countOff', 'pairKeyLetter', 'missingCuratedRow'].forEach((faultName) =>
		checkEqual(`checkPublishedLayer fails on ${faultName}`, runBench('checkPublishedLayer.js', [...layerCompareList, `--plantFault=${faultName}`]), { status: 1, lastLine: 'FAILED' }),
	);

	// checkOnlyAdded: the committed copy, and that copy with one agent more
	const beforeFilePath = path.join(folder, 'before.sqlite');
	const afterFilePath = path.join(folder, 'after.sqlite');
	fs.copyFileSync(committedFilePath, beforeFilePath);
	fs.copyFileSync(committedFilePath, afterFilePath);
	const afterDatabase = new Database(afterFilePath);
	afterDatabase.prepare('INSERT INTO agents (agentIri, agentKind, displayName) VALUES (?, ?, ?)').run('https://w3id.org/EDUcore/agent/judge/smoke', 'judge', 'smoke');
	afterDatabase.close();
	const onlyAddedList = (fromFilePath, toFilePath, addedTableList) => [`--beforeFilePath=${fromFilePath}`, `--afterFilePath=${toFilePath}`, `--addedTableList=${addedTableList}`];
	checkEqual('checkOnlyAdded passes on a row added to a table named', runBench('checkOnlyAdded.js', onlyAddedList(beforeFilePath, afterFilePath, 'layerVersions,agents')), { status: 0, lastLine: 'pass' });
	checkEqual('checkOnlyAdded fails on a row added to a table not named', runBench('checkOnlyAdded.js', onlyAddedList(beforeFilePath, afterFilePath, 'layerVersions')), { status: 1, lastLine: 'FAILED' });
	checkEqual('checkOnlyAdded fails on a row lost', runBench('checkOnlyAdded.js', onlyAddedList(afterFilePath, beforeFilePath, 'agents')), { status: 1, lastLine: 'FAILED' });
	next('', args);
});

pipeRunner(taskList.getList(), {}, (err) => finish(err));
