'use strict';

// Runs the commands of a path file one after another with the real program, and judges each.
//
//     devTools/withDockerLease.sh --memoryGiB=4 --label="path 1" -- node devTools/runPath.js
//         --pathFilePath=devTools/pathRuns/path1.json --resultFolder=PATH [--programFolder=PATH]
//
// The database is the one GRAPHBUILDER_SETTINGS names. Give it a copy of your own.
// --programFolder runs another copy of the program, such as copyWithChangedSource makes.
// It stops at the first step that isn't as expected. A graph made by a step is removed after it.
//
// A step of a path file:
//     what                what it shows
//     request             { switches, values, fileList }, as the program takes it
//     expected            what its result must hold. More may be there
//     expectedErrorList   instead: texts that must be in its error
//     goldRecipe          the recipe whose blocks compareGold must find in the result
//     otherIdPlaceList    the blocks of goldRecipe that are known to get another ID
//     askGraph            a tool and its arguments, run on the graph the step made. It must end with 0
//     changesNothing      the database must have as many rows after it as before

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const makeGraphAccess = require('../frameworkLib/graphAccess/graphAccess');
const { readSettings } = require('../frameworkLib/router/lib/readSettings');
const { matchExpected } = require('./lib/matchExpected');

const toolFolder = path.join(__dirname, '..');
const biggestOutput = 256 * 1024 * 1024;

const { values } = commandLineParser.getParameters({ noFunctions: true });
const [pathFilePath] = values.pathFilePath || [];
const [resultFolder] = values.resultFolder || [];
const [programFolder] = values.programFolder || [toolFolder];

process.global = { xLog: { status: console.error, error: console.error } };

// --------------------------------------------------
// THE DATABASE, BEFORE AND AFTER

const countRows = ({ databaseFilePath }) => {
	const database = new Database(databaseFilePath, { readonly: true });
	const tableNameList = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all();
	const rowCountByTable = Object.fromEntries(
		tableNameList.map((tableName) => [tableName, database.prepare(`SELECT count(*) FROM "${tableName}"`).pluck().get()]),
	);
	database.close();
	return rowCountByTable;
};

// --------------------------------------------------
// ONE STEP

const runProgram = ({ request, resultFilePath }) => {
	const startedAt = Date.now();
	const { status, stdout, stderr } = spawnSync('./graphBuilder', [], {
		cwd: programFolder,
		input: JSON.stringify(request),
		encoding: 'utf8',
		maxBuffer: biggestOutput,
	});
	fs.writeFileSync(resultFilePath, stdout);
	fs.writeFileSync(`${resultFilePath}.stderr`, stderr);
	return { status, stdout, stderr, seconds: Math.round((Date.now() - startedAt) / 1000) };
};

const judgeError = ({ expectedErrorList, ran }) => [
	...(ran.status === 0 ? ['it worked, and should have failed'] : []),
	...expectedErrorList.filter((text) => !ran.stderr.includes(text)).map((text) => `the error doesn't say: ${text}`),
];

const judgeGold = ({ goldRecipe, otherIdPlaceList = [], resultFilePath }) => {
	const argumentList = [
		`--runResultFilePath=${resultFilePath}`,
		`--recipeFilePath=${path.join(toolFolder, goldRecipe)}`,
		...otherIdPlaceList.map((place) => `--otherIdPlace=${place}`),
	];
	const compared = spawnSync('node', [path.join(__dirname, 'compareGold.js'), ...argumentList], { encoding: 'utf8' });
	console.log(compared.stdout.trimEnd());
	return compared.status === 0 ? [] : [`compareGold isn't satisfied. ${compared.stderr}`];
};

const judgeGraph = ({ askGraph, graphName }) => {
	const asked = spawnSync('node', [...askGraph, `--graphName=${graphName}`], { cwd: programFolder, encoding: 'utf8' });
	console.log(`${asked.stdout}${asked.stderr}`.trimEnd());
	return asked.status === 0 ? [] : [`${askGraph[0]} isn't satisfied`];
};

const judgeStep = ({ step, ran, result, resultFilePath }) => {
	const { expected = {}, expectedErrorList, goldRecipe, otherIdPlaceList, askGraph } = step;
	if (expectedErrorList) {
		return judgeError({ expectedErrorList, ran });
	}
	if (!result) {
		return [`it failed: ${ran.stderr.trim().split('\n').slice(-5).join('\n')}`];
	}
	return [
		...matchExpected({ expected, actual: result }),
		...(goldRecipe ? judgeGold({ goldRecipe, otherIdPlaceList, resultFilePath }) : []),
		...(askGraph ? judgeGraph({ askGraph, graphName: result.graph.graphName }) : []),
	];
};

const runStep = ({ step, stepNumber, databaseFilePath, graphAccess }, callback) => {
	const resultFilePath = path.join(resultFolder, `step${stepNumber}.json`);
	const rowsBefore = countRows({ databaseFilePath });

	const ran = runProgram({ request: step.request, resultFilePath });
	const result = ran.status === 0 ? JSON.parse(ran.stdout) : undefined;

	const changeList = step.changesNothing
		? matchExpected({ expected: rowsBefore, actual: countRows({ databaseFilePath }), where: 'the number of rows' })
		: [];
	const faultList = [...judgeStep({ step, ran, result, resultFilePath }), ...changeList];

	console.log(`${faultList.length === 0 ? 'right' : 'WRONG'}  ${stepNumber}. ${step.what}, ${ran.seconds} s`);
	faultList.forEach((fault) => console.log(`       ${fault}`));

	const finish = (removeErr) =>
		callback(removeErr || (faultList.length > 0 ? `step ${stepNumber} isn't as expected` : ''));
	if (result && result.graph) {
		graphAccess.removeGraph({ graphName: result.graph.graphName }, finish);
		return;
	}
	finish('');
};

// --------------------------------------------------
// ALL OF THEM

const taskList = new taskListPlus();

taskList.push((args, next) => {
	next(pathFilePath && resultFolder ? '' : 'give --pathFilePath and --resultFolder', args);
});

// The environment must name the settings: a path run never falls on the project's own database.
taskList.push((args, next) => {
	if (!process.env.GRAPHBUILDER_SETTINGS) {
		next('set GRAPHBUILDER_SETTINGS to the settings file of a copy of the database');
		return;
	}
	readSettings({ environment: process.env, instancesFolder: '' }, (err, settings) => next(err, { ...args, settings }));
});

taskList.push((args, next) => {
	const { stepList } = JSON.parse(fs.readFileSync(pathFilePath, 'utf8'));
	const { databaseFilePath } = args.settings.stores;
	const graphAccess = makeGraphAccess({ settings: args.settings });
	fs.mkdirSync(resultFolder, { recursive: true });

	const stepTaskList = new taskListPlus();
	stepList.forEach((step, index) => {
		stepTaskList.push((stepArgs, nextStep) => {
			runStep({ step, stepNumber: index + 1, databaseFilePath, graphAccess }, (err) => nextStep(err, stepArgs));
		});
	});
	pipeRunner(stepTaskList.getList(), {}, (err) => next(err, args));
});

pipeRunner(taskList.getList(), {}, (err) => {
	console.log(err ? `runPath: ${err}` : 'runPath: every step is as expected');
	process.exitCode = err ? 1 : 0;
});
