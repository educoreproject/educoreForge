'use strict';

// What was paid for: judge answers and embeddings, each saved in one transaction with what it cost.
// Nothing here is ever changed or deleted. Whoever saves first at an address is right.

const { attempt, attemptTransaction } = require('./attempt');
const { sha256 } = require('./sha256');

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
			attempt({ doing: `${moduleName}: reading the answer to ${promptHash}`, work: readAnswer }, callback);
		};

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

				const { provider, model: paidModel, inputTokens, outputTokens } = paidCall;
				database
					.prepare(
						`INSERT INTO judgmentFillingSpend (promptHash, model, rendererVersion, fillingSpendCallListJson)
						VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
					)
					.run(
						promptHash,
						model,
						rendererVersion,
						JSON.stringify([{ provider, model: paidModel, inputTokens, outputTokens }]),
					);
				writePaidCall({ paidCall });

				return {
					judgeAnswer: JSON.parse(readAnswerText({ promptHash, model, rendererVersion })),
					alreadySaved: changes === 0,
				};
			};
			attemptTransaction(
				{ database, doing: `${moduleName}: saving the answer to ${promptHash}`, work: saveAnswer },
				callback,
			);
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
			attempt({ doing: `${moduleName}: reading ${textList.length} embeddings`, work: readEmbeddings }, callback);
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
			attemptTransaction(
				{ database, doing: `${moduleName}: saving ${entryList.length} embeddings`, work: saveBatch },
				callback,
			);
		};

		return { savePaidCall, getJudgeAnswer, saveJudgeAnswer, getEmbeddingList, saveEmbeddingBatch };
	};

module.exports = moduleFunction({ moduleName });
