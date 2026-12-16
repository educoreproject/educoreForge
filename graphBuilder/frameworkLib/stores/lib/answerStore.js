'use strict';

// What was paid for: judge answers and embeddings, each saved in one transaction with what it cost.
// Nothing here is ever changed or deleted. Whoever saves first at an address is right.

const { attempt, attemptTransaction } = require('./attempt');
const { embeddingFrom } = require('./embeddingFrom');
const { requireValid } = require('./requireValid');
const { findFault } = require('../../validators/lib/findFault');
const { sha256 } = require('./sha256');
const embeddingValidator = require('../../validators/embedding/embedding');
const judgeAnswerValidator = require('../../validators/judgeAnswer/judgeAnswer');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const atAddress = 'promptHash = ? AND model = ? AND rendererVersion = ?';

const moduleFunction =
	({ moduleName } = {}) =>
	({ database }) => {
		// --------------------------------------------------
		// WHAT A CALL COST

		const writePaidCall = ({ paidCall }) => {
			database
				.prepare(
					`INSERT INTO paidCalls (callKind, provider, model, inputTokens, outputTokens, dollars, outcome,
						requestHash, itemCount, refusedText, recipeName)
					VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.run(
					paidCall.callKind,
					paidCall.provider,
					paidCall.model,
					paidCall.inputTokens,
					paidCall.outputTokens,
					paidCall.dollars,
					paidCall.outcome,
					paidCall.requestHash,
					paidCall.itemCount,
					paidCall.refusedText,
					paidCall.recipeName,
				);
		};

		const savePaidCall = ({ paidCall }, callback) => {
			const saveCall = () => {
				writePaidCall({ paidCall });
				return {};
			};
			attemptTransaction(
				{ database, doing: `${moduleName}: saving the cost of a call to ${paidCall.model}`, work: saveCall },
				(err) => callback(err),
			);
		};

		// --------------------------------------------------
		// JUDGE ANSWERS
		// What an answer must hold is said by the form of its question, which the bridge has. So the
		// bridge validates the answer, and the store its address. An address with a part missing would
		// look like an answer that nobody has bought yet.

		const askAboutAnswerAddress = (address) => () =>
			findFault({ what: 'the address', validate: judgeAnswerValidator.validateAddress, request: { address } });

		const readAnswerText = ({ promptHash, model, rendererVersion }) =>
			database
				.prepare(`SELECT judgmentJson FROM judgmentCacheEntries WHERE ${atAddress}`)
				.pluck()
				.get(promptHash, model, rendererVersion);

		const getJudgeAnswer = ({ promptHash, model, rendererVersion }, callback) => {
			const readAnswer = () => {
				const answerText = readAnswerText({ promptHash, model, rendererVersion });
				return answerText === undefined ? null : JSON.parse(answerText);
			};
			const doing = `${moduleName}: reading the answer to ${promptHash}`;
			const questionList = [askAboutAnswerAddress({ promptHash, model, rendererVersion })];
			requireValid({ doing, questionList }, (faultErr) => {
				if (faultErr) {
					callback(faultErr);
					return;
				}
				attempt({ doing, work: readAnswer }, callback);
			});
		};

		const saveSpend = ({ promptHash, model, rendererVersion, paidCall }) => {
			const { provider, model: paidModel, inputTokens, outputTokens } = paidCall;
			const callListText = JSON.stringify([{ provider, model: paidModel, inputTokens, outputTokens }]);
			database
				.prepare(
					`INSERT INTO judgmentFillingSpend (promptHash, model, rendererVersion, fillingSpendCallListJson)
					VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
				)
				.run(promptHash, model, rendererVersion, callListText);
			writePaidCall({ paidCall });
		};

		// paidCall is null when the judge called nobody.
		const saveJudgeAnswer = (
			{ promptHash, model, rendererVersion, judgeAnswer, generation, paidCall },
			callback,
		) => {
			const saveAnswer = () => {
				const { changes } = database
					.prepare(
						`INSERT INTO judgmentCacheEntries (promptHash, model, rendererVersion, judgmentJson, generation)
						VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
					)
					.run(promptHash, model, rendererVersion, JSON.stringify(judgeAnswer), generation);

				if (paidCall) {
					saveSpend({ promptHash, model, rendererVersion, paidCall });
				}

				return {
					judgeAnswer: JSON.parse(readAnswerText({ promptHash, model, rendererVersion })),
					alreadySaved: changes === 0,
				};
			};
			const doing = `${moduleName}: saving the answer to ${promptHash}`;
			const questionList = [askAboutAnswerAddress({ promptHash, model, rendererVersion })];
			requireValid({ doing, questionList }, (faultErr) => {
				if (faultErr) {
					callback(faultErr);
					return;
				}
				attemptTransaction({ database, doing, work: saveAnswer }, callback);
			});
		};

		// --------------------------------------------------
		// EMBEDDINGS

		const getEmbeddingList = ({ embeddingModelVersion, embeddingDims, textList }, callback) => {
			const readEmbeddings = () => {
				const statement = database
					.prepare(
						`SELECT vectorBase64 FROM vectorCacheEntries
						WHERE embeddingModelVersion = ? AND embeddingDims = ? AND textHash = ?`,
					)
					.pluck();
				return textList.map((sourceText) => {
					const vectorBase64 = statement.get(embeddingModelVersion, embeddingDims, sha256(sourceText));
					return vectorBase64 === undefined ? null : Buffer.from(vectorBase64, 'base64');
				});
			};
			const doing = `${moduleName}: reading ${textList.length} embeddings`;
			const questionList = textList.map((sourceText, index) => () => {
				const address = { embeddingModelVersion, embeddingDims, sourceText };
				return findFault({ what: `text ${index + 1}`, validate: embeddingValidator.validateAddress, request: { address } });
			});
			requireValid({ doing, questionList }, (faultErr) => {
				if (faultErr) {
					callback(faultErr);
					return;
				}
				attempt({ doing, work: readEmbeddings }, callback);
			});
		};

		const saveEmbeddingBatch = ({ embeddingModelVersion, embeddingDims, entryList, paidCall }, callback) => {
			const saveBatch = () => {
				const statement = database.prepare(
					`INSERT INTO vectorCacheEntries (embeddingModelVersion, embeddingDims, textHash, vectorBase64, sourceText)
					VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
				);
				const changesList = entryList.map(
					({ sourceText, vectorBuffer }) =>
						statement.run(
							embeddingModelVersion,
							embeddingDims,
							sha256(sourceText),
							vectorBuffer.toString('base64'),
							sourceText,
						).changes,
				);
				writePaidCall({ paidCall });
				return { savedCount: changesList.filter((changes) => changes === 1).length };
			};
			const doing = `${moduleName}: saving ${entryList.length} embeddings`;
			const questionList = entryList.map(({ sourceText, vectorBuffer }, index) => () => {
				const embedding = embeddingFrom({ embeddingModelVersion, embeddingDims, sourceText, vectorBuffer });
				return findFault({ what: `embedding ${index + 1}`, validate: embeddingValidator.validate, request: { embedding } });
			});
			requireValid({ doing, questionList }, (faultErr) => {
				if (faultErr) {
					callback(faultErr);
					return;
				}
				attemptTransaction({ database, doing, work: saveBatch }, callback);
			});
		};

		return { savePaidCall, getJudgeAnswer, saveJudgeAnswer, getEmbeddingList, saveEmbeddingBatch };
	};

module.exports = moduleFunction({ moduleName });
