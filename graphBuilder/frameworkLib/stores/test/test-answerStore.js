'use strict';

// Judge answers, embeddings and what they cost. Other programs, started below from this same file,
// save and are killed at once, or save at the same address at the same time.

const { spawn } = require('child_process');
const Database = require('better-sqlite3');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { openStores } = require('../stores');
const { makeTestStores, countRows } = require('./makeTestStores');

const address = { promptHash: 'ef'.repeat(32), model: 'm#judgeConfig:1', rendererVersion: 'r' };
const paidCall = {
	callKind: 'judge',
	provider: 'p',
	model: 'm',
	inputTokens: 10,
	outputTokens: 2,
	dollars: 0.5,
	outcome: 'saved',
	requestHash: address.promptHash,
	itemCount: 1,
	recipeName: 'toy',
};
const answerOf = (choice) => ({ choice, rationale: 'é' });

const runSaver = ({ databaseFilePath, choice }, callback) => {
	const saver = spawn(process.execPath, [__filename, databaseFilePath, choice], { stdio: ['ignore', 'pipe', 'inherit'] });
	let output = '';
	saver.stdout.on('data', (piece) => {
		output += piece;
	});
	saver.on('close', (code, signal) => callback({ output, signal }));
};

// --------------------------------------------------
// THE OTHER PROGRAM: SAVES ONE ANSWER AND KILLS ITSELF

const [databaseFilePathToFill, choiceToSave] = process.argv.slice(2);
if (databaseFilePathToFill) {
	openStores({ databaseFilePath: databaseFilePathToFill }, (openingErr, stores) => {
		stores.saveJudgeAnswer({ ...address, judgeAnswer: answerOf(choiceToSave), generation: 'g', paidCall }, (err, result) => {
			require('fs').writeSync(1, err || result.judgeAnswer.choice);
			process.kill(process.pid, 'SIGKILL');
		});
	});
	return;
}

// --------------------------------------------------
// EMBEDDINGS, AND AN ANSWER THAT WAS REFUSED

makeTestStores(({ stores, databaseFilePath }) => {
	const model = { embeddingModelVersion: 'model-a', embeddingDims: 1024 };
	const embeddingCall = { ...paidCall, callKind: 'embedding', requestHash: undefined, itemCount: 2 };
	const entryList = [
		{ sourceText: 'one', vectorBuffer: Buffer.alloc(4096, 1) },
		{ sourceText: 'zwei é', vectorBuffer: Buffer.alloc(4096, 2) },
	];
	stores.saveEmbeddingBatch({ ...model, entryList, paidCall: embeddingCall }, (err, result) =>
		checkEqual('two embeddings saved', [err, result], ['', { savedCount: 2 }]),
	);
	stores.saveEmbeddingBatch({ ...model, entryList: entryList.slice(1), paidCall: embeddingCall }, (err, result) =>
		checkEqual('the second is there already', result, { savedCount: 0 }),
	);
	stores.getEmbeddingList({ ...model, textList: ['zwei é', 'three', 'one'] }, (err, vectorList) =>
		checkEqual('in the order of the texts', vectorList, [Buffer.alloc(4096, 2), null, Buffer.alloc(4096, 1)]),
	);
	stores.savePaidCall({ paidCall: { ...paidCall, outcome: 'refused', refusedText: 'nonsense' } }, (err) =>
		checkEqual('a refused answer', err, ''),
	);
	stores.savePaidCall({ paidCall: { ...paidCall, dollars: undefined } }, (err) =>
		checkIncludes('a cost without dollars', err, 'paidCalls.dollars'),
	);
	stores.getJudgeAnswer(address, (err, answer) => checkEqual('no answer yet', [err, answer], ['', null]));
	checkEqual('three calls have a row', countRows({ databaseFilePath, tableName: 'paidCalls' }), 3);
	stores.close();

	// --------------------------------------------------
	// KILLED STRAIGHT AFTER

	runSaver({ databaseFilePath, choice: 'first' }, ({ output, signal }) => {
		checkEqual('it saved and was killed', [output, signal], ['first', 'SIGKILL']);

		const database = new Database(databaseFilePath);
		checkEqual('the answer is there', JSON.parse(database.prepare('SELECT judgmentJson FROM judgmentCacheEntries').pluck().get()), answerOf('first'));
		checkEqual(
			'and its cost, for publishing',
			database.prepare('SELECT fillingSpendCallListJson FROM judgmentFillingSpend').pluck().get(),
			'[{"provider":"p","model":"m","inputTokens":10,"outputTokens":2}]',
		);
		checkEqual('and its cost, for people', database.prepare('SELECT count(*) FROM paidCalls').pluck().get(), 4);
		database.close();
		saveAtOneAddress();
	});
});

// --------------------------------------------------
// TWO PROGRAMS AT ONE ADDRESS

const saveAtOneAddress = () =>
	makeTestStores(({ stores, databaseFilePath }) => {
		stores.close();
		const outputList = [];
		const onSaved = ({ output }) => {
			outputList.push(output);
			if (outputList.length < 2) {
				return;
			}
			checkEqual('both get the same answer', outputList[0], outputList[1]);
			checkEqual('which is one of the two', ['left', 'right'].includes(outputList[0]), true);
			checkEqual('one answer', countRows({ databaseFilePath, tableName: 'judgmentCacheEntries' }), 1);
			checkEqual('both were paid for', countRows({ databaseFilePath, tableName: 'paidCalls' }), 2);
			finish();
		};
		runSaver({ databaseFilePath, choice: 'left' }, onSaved);
		runSaver({ databaseFilePath, choice: 'right' }, onSaved);
	});
