'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { runAtMost } = require('../../../frameworkLib/runAtMost');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const namedTextCount = 3;
const namedTextLength = 80;
const bytesPerNumber = 4;

const countBytes = (entryList) => entryList.reduce((sum, { sourceText }) => sum + Buffer.byteLength(sourceText, 'utf8'), 0);

const nameText = ({ sourceText }) => `'${sourceText.slice(0, namedTextLength)}'`;

const splitIntoBatches = ({ list, batchSize }) =>
	Array.from({ length: Math.ceil(list.length / batchSize) }, (unused, index) => list.slice(index * batchSize, (index + 1) * batchSize));

// Finds the vector of every text, and buys those that aren't saved if the spend limit allows it. Each batch is saved, with
// its cost, before the next is asked for: a run that stops here goes on from there next time.
const moduleFunction =
	({ moduleName } = {}) =>
	({ stores, spendGuard, voyageEmbedder, embedderSettings }) =>
	({ textByVectorId, recipeName }, callback) => {
		const { model, dimensions, textsPerCall, dollarsPerMillionInputTokens } = embedderSettings;
		const { xLog } = process.global;
		const entryList = [...textByVectorId].map(([vectorId, sourceText]) => ({ vectorId, sourceText }));

		// A text never has more tokens than bytes.
		const priceTokens = (tokenCount) => (tokenCount * dollarsPerMillionInputTokens) / 1e6;
		const mostDollarsFor = (list) => priceTokens(countBytes(list));

		// --------------------------------------------------
		// BUY ONE BATCH

		const saveCost = ({ paidCall, problem }, costCallback) => {
			stores.savePaidCall({ paidCall }, (saveError) => costCallback([problem, saveError].filter(Boolean).join('; and ')));
		};

		const buyBatch = (batch, batchCallback) => {
			const localCallback = (err, answer) => {
				const { outcome, inputTokens = countBytes(batch), refusedText = null, vectorBufferList } = answer;
				const dollars = outcome ? priceTokens(inputTokens) : 0;
				const paidCall = {
					callKind: 'embedding',
					provider: voyageEmbedder.providerName,
					model,
					inputTokens,
					outputTokens: 0,
					dollars,
					outcome,
					requestHash: null,
					itemCount: batch.length,
					refusedText,
					recipeName,
				};
				spendGuard.settle({ mostDollars: mostDollarsFor(batch), dollars });

				if (err && !outcome) {
					batchCallback(err);
					return;
				}
				if (err) {
					saveCost({ paidCall, problem: err }, batchCallback);
					return;
				}
				const boughtList = batch.map((entry, index) => ({ ...entry, vectorBuffer: vectorBufferList[index] }));
				const request = { embeddingModelVersion: model, embeddingDims: dimensions, entryList: boughtList, paidCall };
				stores.saveEmbeddingBatch(request, (refusal) => {
					if (!refusal) {
						batchCallback('', { boughtList, dollars });
						return;
					}
					// It was paid for and nothing of it is saved, so at least its cost must be.
					xLog.error(`${moduleName}: ${refusal}`);
					saveCost({ paidCall: { ...paidCall, outcome: 'refused', refusedText: refusal }, problem: refusal }, batchCallback);
				});
			};
			voyageEmbedder.embed({ textList: batch.map(({ sourceText }) => sourceText) }, localCallback);
		};

		const taskList = new taskListPlus();

		// --------------------------------------------------
		// THOSE THAT ARE SAVED

		taskList.push((args, next) => {
			const localCallback = (err, bufferList) => {
				if (err) {
					next(err);
					return;
				}
				const wrongEntry = entryList.find((entry, index) => bufferList[index] && bufferList[index].length !== dimensions * bytesPerNumber);
				const problem = wrongEntry ? `the saved vector of ${nameText(wrongEntry)} isn't ${dimensions} numbers` : '';
				next(problem, { ...args, bufferList, missingList: entryList.filter((entry, index) => !bufferList[index]) });
			};
			const textList = entryList.map(({ sourceText }) => sourceText);
			stores.getEmbeddingList({ embeddingModelVersion: model, embeddingDims: dimensions, textList }, localCallback);
		});

		// --------------------------------------------------
		// MAY THE OTHERS BE BOUGHT?

		taskList.push((args, next) => {
			const { missingList } = args;
			if (missingList.length === 0) {
				next('', args);
				return;
			}
			const mostDollars = mostDollarsFor(missingList);
			const missingText = `${missingList.length} texts have no saved vector. They would cost at most $${mostDollars.toFixed(6)}`;
			xLog.status(missingText);
			if (!spendGuard.reserve({ mostDollars })) {
				const { spendLimit, spentDollars } = spendGuard.getTotals();
				const firstText = missingList.slice(0, namedTextCount).map(nameText).join(', ');
				next(`${missingText}. The spend limit is $${spendLimit}, and $${spentDollars.toFixed(6)} is spent. The first are ${firstText}`);
				return;
			}
			next('', args);
		});

		// --------------------------------------------------
		// BUY THEM

		taskList.push((args, next) => {
			const batchList = splitIntoBatches({ list: args.missingList, batchSize: textsPerCall });
			runAtMost({ limit: 1, itemList: batchList, worker: buyBatch }, (err, resultList) => {
				if (err) {
					const boughtCount = resultList.filter(Boolean).reduce((sum, { boughtList }) => sum + boughtList.length, 0);
					next(`${err}. ${boughtCount} of the ${args.missingList.length} missing vectors were bought and saved`);
					return;
				}
				next('', { ...args, resultList });
			});
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			const { bufferList, missingList, resultList } = args;
			const boughtEntryList = resultList.flatMap(({ boughtList }) => boughtList);
			const boughtBufferByVectorId = new Map(boughtEntryList.map(({ vectorId, vectorBuffer }) => [vectorId, vectorBuffer]));
			callback('', {
				vectorList: entryList.map(({ vectorId, sourceText }, index) => ({
					vectorId,
					embeddingModelVersion: model,
					embeddingDims: dimensions,
					sourceText,
					vectorBuffer: bufferList[index] || boughtBufferByVectorId.get(vectorId),
				})),
				savedVectorCount: entryList.length - missingList.length,
				boughtVectorCount: missingList.length,
				dollars: resultList.reduce((sum, result) => sum + result.dollars, 0),
			});
		});
	};

module.exports = moduleFunction({ moduleName });
