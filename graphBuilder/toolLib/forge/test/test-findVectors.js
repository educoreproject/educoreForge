'use strict';

process.global = { xLog: { status: () => {}, error: () => {} } };

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const makeSpendGuard = require('../../../frameworkLib/spendGuard/spendGuard');
const makeFindVectors = require('../lib/findVectors');
const { makeVoyageEmbedder } = require('../lib/voyageEmbedder');

// A dollar for each token
const embedderSettings = {
	url: 'https://example.org/embed',
	model: 'made-up',
	dimensions: 2,
	textsPerCall: 2,
	dollarsPerMillionInputTokens: 1e6,
	apiKeyEnvironmentName: 'MADE_UP_KEY',
};
const textByVectorId = new Map(['aa', 'bb', 'cc', 'dd', 'é'].map((text) => [`id of ${text}`, text]));
const toBuffer = (numberList) => Buffer.from(Float32Array.from(numberList).buffer);

// --------------------------------------------------
// STAND-INS FOR THE NETWORK AND THE STORE

const replyTo = ({ input }) => ({
	statusCode: 200,
	replyText: JSON.stringify({ data: input.map((text) => ({ embedding: [text.length, 1] })), usage: { total_tokens: 3 } }),
});
const replyWith = (replyBody) => () => ({ statusCode: 200, replyText: JSON.stringify(replyBody) });

const find = ({ spendLimit, savedTextList = [], replyList = [], saveErrorList = [], savedBuffer = toBuffer([9, 9]), environment = { MADE_UP_KEY: 'not a real one' } }, callback) => {
	const askedList = [];
	const batchList = [];
	const paidCallList = [];
	const stores = {
		getEmbeddingList: ({ textList }, whenRead) => whenRead('', textList.map((text) => (savedTextList.includes(text) ? savedBuffer : null))),
		saveEmbeddingBatch: ({ entryList, paidCall }, whenSaved) => {
			const saveError = saveErrorList[batchList.length] || '';
			batchList.push({ textList: entryList.map(({ sourceText }) => sourceText), dollars: paidCall.dollars, saveError });
			whenSaved(saveError);
		},
		savePaidCall: ({ paidCall }, whenSaved) => {
			paidCallList.push([paidCall.outcome, paidCall.dollars, paidCall.itemCount]);
			whenSaved('');
		},
	};
	const post = ({ body }, whenAnswered) => {
		const { err = '', ...reply } = (replyList[askedList.length] || replyTo)(body);
		askedList.push(body);
		whenAnswered(err, reply);
	};
	const spendGuard = makeSpendGuard({ spendLimit });
	const voyageEmbedder = makeVoyageEmbedder({ embedderSettings, environment, post });
	const findVectors = makeFindVectors({ stores, spendGuard, voyageEmbedder, embedderSettings });
	findVectors({ textByVectorId, recipeName: 'test' }, (err, found) =>
		callback(err, { found, askedList, batchList, paidCallList, spentDollars: spendGuard.getTotals().spentDollars })
	);
};

const taskList = new taskListPlus();
const check = (what, request, checkResult) => {
	taskList.push((args, next) => find(request, (err, result) => next('', (checkResult(what, err, result), args))));
};

// --------------------------------------------------
// WITHIN THE LIMIT

check('all are saved', { spendLimit: 0, savedTextList: [...textByVectorId.values()] }, (what, err, { found, askedList }) => {
	checkEqual(what, [err, askedList.length, found.savedVectorCount, found.boughtVectorCount, found.dollars], ['', 0, 5, 0, 0]);
	checkEqual('a vector as the store takes it', found.vectorList[0], {
		vectorId: 'id of aa',
		embeddingModelVersion: 'made-up',
		embeddingDims: 2,
		sourceText: 'aa',
		vectorBuffer: toBuffer([9, 9]),
	});
});

check('three are bought, in two batches', { spendLimit: 6, savedTextList: ['aa', 'cc'] }, (what, err, { found, askedList, batchList }) => {
	checkEqual(what, [err, found.savedVectorCount, found.boughtVectorCount, found.dollars], ['', 2, 3, 6]);
	checkEqual('what was asked', askedList[0], { input: ['bb', 'dd'], model: 'made-up', output_dimension: 2 });
	checkEqual('what was saved', batchList, [
		{ textList: ['bb', 'dd'], dollars: 3, saveError: '' },
		{ textList: ['é'], dollars: 3, saveError: '' },
	]);
	checkEqual('each text has its own', found.vectorList.map(({ vectorBuffer }) => new Float32Array(new Uint8Array(vectorBuffer).buffer)[0]), [9, 2, 9, 2, 1]);
});

// --------------------------------------------------
// NOT WITHIN IT

check('the limit is 0', { spendLimit: 0, savedTextList: ['aa'] }, (what, err, { askedList }) => {
	checkIncludes(what, err, "4 texts have no saved vector of the model made-up. They would cost at most $8.000000. The spend limit is $0, and $0.000000 is spent. The first are 'bb', 'cc', 'dd'");
	checkEqual('nothing is asked', askedList.length, 0);
});
check('the limit is a little too low', { spendLimit: 7.9, savedTextList: ['aa'] }, (what, err, { askedList }) => {
	checkIncludes(what, err, 'The spend limit is $7.9');
	checkEqual('nothing is bought of it', askedList.length, 0);
});

// --------------------------------------------------
// WHAT GOES WRONG AT THE SECOND OF THREE BATCHES: the first stays saved, and the third isn't asked for

const faultCaseList = [
	['no reply', () => ({ err: 'socket hang up' }), 'socket hang up', [['unknown', 4, 2]]],
	['a status', () => ({ statusCode: 429, replyText: 'slow down' }), 'status 429: slow down', []],
	['too few vectors', replyWith({ data: [{ embedding: [1, 1] }], usage: { total_tokens: 2 } }), 'it has 1 vectors for 2 texts', [['refused', 2, 2]]],
	['a short vector', replyWith({ data: [{ embedding: [1, 1] }, { embedding: [1] }], usage: { total_tokens: 2 } }), "isn't 2 numbers", [['refused', 2, 2]]],
	['a null in a vector', replyWith({ data: [{ embedding: [1, 1] }, { embedding: [1, null] }], usage: { total_tokens: 2 } }), "isn't 2 numbers", [['refused', 2, 2]]],
	['no price', replyWith({ data: [{ embedding: [1, 1] }, { embedding: [1, 1] }] }), 'does not say how many tokens', [['unknown', 4, 2]]],
	['no JSON', () => ({ statusCode: 200, replyText: '<html>' }), 'does not say how many tokens', [['unknown', 4, 2]]],
];
faultCaseList.forEach(([faultName, reply, expectedText, expectedPaidCallList]) => {
	check(faultName, { spendLimit: 100, replyList: [replyTo, reply] }, (what, err, { askedList, batchList, paidCallList, spentDollars }) => {
		checkIncludes(what, err, expectedText);
		checkIncludes(`${what}: what there is`, err, '2 of the 5 missing vectors were bought and saved');
		checkEqual(`${what}: asked and saved`, [askedList.length, batchList.length], [2, 1]);
		checkEqual(`${what}: its cost is kept`, paidCallList, expectedPaidCallList);
		checkEqual(`${what}: it counts as spent`, spentDollars, 3 + expectedPaidCallList.reduce((sum, [, dollars]) => sum + dollars, 0));
	});
});

check('the store refuses a batch', { spendLimit: 100, saveErrorList: ['', 'disk full'] }, (what, err, { paidCallList }) => {
	checkIncludes(what, err, 'disk full. 2 of the 5');
	checkEqual('its cost is kept all the same', paidCallList, [['refused', 3, 2]]);
});
check('no key', { spendLimit: 100, environment: {} }, (what, err, { askedList }) => {
	checkIncludes(what, err, 'the environment variable MADE_UP_KEY is not set');
	checkEqual('nothing is sent', askedList.length, 0);
});
check('a saved vector of another length', { spendLimit: 0, savedTextList: ['cc'], savedBuffer: toBuffer([1]) }, (what, err) => {
	checkIncludes(what, err, "the saved vector of 'cc' isn't 2 numbers");
});

pipeRunner(taskList.getList(), {}, finish);
