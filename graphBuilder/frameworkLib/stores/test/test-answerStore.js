'use strict';

// Judge answers, embeddings and what they cost. Other programs, started below from this same file,
// save and are killed at once, or save at the same address at the same time.

const { spawn } = require('child_process');
const Database = require('better-sqlite3');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { openStores } = require('../stores');
const { makeTestStores, countRows } = require('./makeTestStores');
const { makeVectorBuffer } = require('../../validators/test/madeUpThings');

const address = { promptHash: 'ef'.repeat(32), model: `m#judgeConfig:${'12'.repeat(32)}`, rendererVersion: 'r' };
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
// EMBEDDINGS, AN ANSWER THAT WAS REFUSED, AND ONE THAT NOBODY WAS CALLED FOR

makeTestStores(({ stores, databaseFilePath }) => {
	const model = { embeddingModelVersion: 'model-a', embeddingDims: 1024 };
	const embeddingCall = { ...paidCall, callKind: 'embedding', requestHash: undefined, itemCount: 2 };
	const entryList = [
		{ sourceText: 'one', vectorBuffer: makeVectorBuffer(1) },
		{ sourceText: 'zwei é', vectorBuffer: makeVectorBuffer(2) },
	];
	stores.saveEmbeddingBatch({ ...model, entryList, paidCall: embeddingCall }, (err, result) =>
		checkEqual('two embeddings saved', [err, result], ['', { savedCount: 2 }]),
	);
	stores.saveEmbeddingBatch({ ...model, entryList: entryList.slice(1), paidCall: embeddingCall }, (err, result) =>
		checkEqual('the second is there already', result, { savedCount: 0 }),
	);
	stores.getEmbeddingList({ ...model, textList: ['zwei é', 'three', 'one'] }, (err, vectorList) =>
		checkEqual('in the order of the texts', vectorList, [makeVectorBuffer(2), null, makeVectorBuffer(1)]),
	);
	stores.savePaidCall({ paidCall: { ...paidCall, outcome: 'refused', refusedText: 'nonsense' } }, (err) =>
		checkEqual('a refused answer', err, ''),
	);
	stores.savePaidCall({ paidCall: { ...paidCall, dollars: undefined } }, (err) =>
		checkIncludes('a cost without dollars', err, 'paidCalls.dollars'),
	);

	// A wrong row would stay for good, and an address with a part missing would look like a question
	// that nobody has asked yet.
	const isRefused = (what, part) => (err) => checkIncludes(what, err, part);
	const wrongEntry = { sourceText: 'short', vectorBuffer: Buffer.alloc(12, 1) };
	const emptyEntry = { sourceText: 'empty', vectorBuffer: makeVectorBuffer(0) };
	stores.saveEmbeddingBatch({ ...model, entryList: [wrongEntry], paidCall: embeddingCall }, isRefused('a short vector', 'It has 12 bytes'));
	stores.saveEmbeddingBatch({ ...model, entryList: [emptyEntry], paidCall: embeddingCall }, isRefused('only zeros', 'vectorIsNotAllZero'));
	stores.getEmbeddingList({ embeddingDims: 1024, textList: ['one'] }, isRefused('no model', 'embeddingModelVersion is missing'));
	stores.getEmbeddingList({ ...model, textList: ['one', ''] }, isRefused('an empty text', 'text 2'));
	const { rendererVersion, ...partOfAddress } = address;
	stores.getJudgeAnswer(partOfAddress, isRefused('no wording, asked', 'rendererVersion is missing'));
	stores.saveJudgeAnswer({ ...partOfAddress, judgeAnswer: answerOf('x'), paidCall }, isRefused('no wording, saved', 'rendererVersion is missing'));

	stores.getJudgeAnswer(address, (err, answer) => checkEqual('no answer yet', [err, answer], ['', null]));
	const freeAddress = { ...address, promptHash: 'cd'.repeat(32) };
	const freeAnswer = { ...freeAddress, judgeAnswer: answerOf('free'), generation: 'g', paidCall: null };
	stores.saveJudgeAnswer(freeAnswer, (err, { judgeAnswer }) =>
		checkEqual('an answer that nobody was called for', [err, judgeAnswer], ['', answerOf('free')]),
	);
	checkEqual('it has no cost', countRows({ databaseFilePath, tableName: 'judgmentFillingSpend' }), 0);

	checkEqual('three calls have a row', countRows({ databaseFilePath, tableName: 'paidCalls' }), 3);
	stores.close();

	// --------------------------------------------------
	// KILLED STRAIGHT AFTER

	runSaver({ databaseFilePath, choice: 'first' }, ({ output, signal }) => {
		checkEqual('it saved and was killed', [output, signal], ['first', 'SIGKILL']);

		const database = new Database(databaseFilePath);
		checkEqual('the answer is there', JSON.parse(database.prepare('SELECT judgmentJson FROM judgmentCacheEntries WHERE promptHash = ?').pluck().get(address.promptHash)), answerOf('first'));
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
