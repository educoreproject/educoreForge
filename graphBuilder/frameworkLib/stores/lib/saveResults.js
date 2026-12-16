'use strict';

// Saves what forge and bridge made: blocks, with the vectors or the decisions that belong to them.
// Each save asks, in its own transaction, whether the new things fit what is already stored.

const { attemptTransaction } = require('./attempt');
const { boundAsText, refuseTooBig } = require('./bigText');
const { sha256 } = require('./sha256');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ database, putOnShelf }) => {
		const firstRefusal = (refusalList) => refusalList.find(Boolean) || '';

		const refuseMissing = ({ missingList, whatIsMissing }) =>
			missingList.length > 0
				? `${missingList.length} ${whatIsMissing} not there, the first of them ${missingList[0]}`
				: '';

		// --------------------------------------------------
		// DOES IT FIT?

		const refuseMissingBase = ({ block, blockList }) => {
			const statement = database.prepare('SELECT 1 FROM blocks WHERE refId = ?');
			const savedNow = new Set(blockList.map(({ schemaBlockRefId }) => schemaBlockRefId));
			const missingList = (block.requiredSchemaBlockRefIdList || []).filter(
				(schemaBlockRefId) => !savedNow.has(schemaBlockRefId) && !statement.get(schemaBlockRefId),
			);
			return refuseMissing({ missingList, whatIsMissing: `blocks that ${block.subject} requires are` });
		};

		const refuseMissingVector = ({ block, vectorList }) => {
			const statement = database.prepare('SELECT 1 FROM vectors WHERE vectorId = ?');
			const savedNow = new Set(vectorList.map(({ vectorId }) => vectorId));
			const pointedTo = new Set(
				[...block.nodeByStableId.values()].map(({ embeddingRef }) => embeddingRef).filter(Boolean),
			);
			const missingList = [...pointedTo].filter((vectorId) => !savedNow.has(vectorId) && !statement.get(vectorId));
			return refuseMissing({ missingList, whatIsMissing: `vectors that ${block.subject} points to are` });
		};

		const refuseMissingDecision = ({ block, savedHash }) => {
			const statement = database.prepare('SELECT 1 FROM decisionBlocks WHERE decisionBlockHash = ?');
			const namedHashes = new Set(
				block.edgeList.map(({ propertyByName }) => propertyByName.decisionBlockHash).filter(Boolean),
			);
			const missingList = [...namedHashes].filter((namedHash) => namedHash !== savedHash && !statement.get(namedHash));
			return refuseMissing({ missingList, whatIsMissing: `decisions that the edges of ${block.subject} name are` });
		};

		// --------------------------------------------------
		// WRITING ROWS

		const writeBlock = ({ block, producedBy }) => {
			const { schemaBlockRefId, blockType, subject, version, requiredSchemaBlockRefIdList, blockBuffer } = block;
			const { changes } = database
				.prepare(
					`INSERT INTO blocks (refId, kind, subject, version, requires, text, producedBy)
					VALUES (?, ?, ?, ?, ?, ${boundAsText}, ?) ON CONFLICT (refId) DO NOTHING`,
				)
				.run(
					schemaBlockRefId,
					blockType,
					subject,
					version,
					requiredSchemaBlockRefIdList && JSON.stringify([...requiredSchemaBlockRefIdList].sort()),
					blockBuffer,
					producedBy,
				);
			return { alreadySaved: changes === 0 };
		};

		const writeVectors = ({ vectorList }) => {
			const statement = database.prepare(
				`INSERT INTO vectors (vectorId, modelVersion, dims, dtype, inputText, vector, vectorHash)
				VALUES (?, ?, ?, 'float32', ?, ?, ?) ON CONFLICT (vectorId) DO NOTHING`,
			);
			vectorList.forEach(({ vectorId, embeddingModelVersion, embeddingDims, sourceText, vectorBuffer }) => {
				statement.run(
					vectorId,
					embeddingModelVersion,
					embeddingDims,
					sourceText,
					vectorBuffer,
					sha256(vectorBuffer),
				);
			});
		};

		const writeDecisions = ({ decisionBlockHash, decisions }) => {
			database
				.prepare(
					`INSERT INTO decisionBlocks (decisionBlockHash, pairKey, frozenText)
					VALUES (?, ?, ${boundAsText}) ON CONFLICT (decisionBlockHash) DO NOTHING`,
				)
				.run(decisionBlockHash, decisions.pairKey, decisions.decisionBuffer);
		};

		const refuseBigBlock = ({ block }) => refuseTooBig({ textName: block.subject, textBuffer: block.blockBuffer });

		// --------------------------------------------------
		// WHAT FORGE MADE: THE BASE BLOCK, THEN ITS LAYERS
		// They go on the shelf with the base block last, so that it is the one used most recently.

		const saveForgeResult = ({ blockList, vectorList, producedBy }, callback) => {
			const saveAll = () => {
				const refusal = firstRefusal(
					blockList.flatMap((block) => [
						refuseBigBlock({ block }),
						refuseMissingBase({ block, blockList }),
						refuseMissingVector({ block, vectorList }),
					]),
				);
				if (refusal) {
					return { refusal };
				}
				writeVectors({ vectorList });
				return {
					alreadySavedList: blockList
						.filter((block) => writeBlock({ block, producedBy }).alreadySaved)
						.map(({ schemaBlockRefId }) => schemaBlockRefId),
				};
			};

			const doing = `${moduleName}: saving ${blockList.map(({ subject }) => subject).join(', ')}`;
			attemptTransaction({ database, doing, work: saveAll }, (err, outcome) => {
				if (err) {
					callback(err);
					return;
				}
				[...blockList].reverse().forEach((block) => putOnShelf({ block }));
				callback('', {
					schemaBlockRefIdList: blockList.map(({ schemaBlockRefId }) => schemaBlockRefId),
					alreadySavedList: outcome.alreadySavedList,
				});
			});
		};

		// --------------------------------------------------
		// WHAT BRIDGE MADE: ONE BLOCK AND ITS DECISIONS
		// A bridge between two standards that only follows their own files has no decisions.

		const saveBridgeResult = ({ block, decisions, producedBy }, callback) => {
			const decisionBlockHash = decisions && sha256(decisions.decisionBuffer);

			const saveBoth = () => {
				const refusal = firstRefusal([
					refuseBigBlock({ block }),
					decisions &&
						refuseTooBig({ textName: `the decisions of ${decisions.pairKey}`, textBuffer: decisions.decisionBuffer }),
					refuseMissingBase({ block, blockList: [] }),
					refuseMissingDecision({ block, savedHash: decisionBlockHash }),
				]);
				if (refusal) {
					return { refusal };
				}
				if (decisions) {
					writeDecisions({ decisionBlockHash, decisions });
				}
				return writeBlock({ block, producedBy });
			};

			attemptTransaction(
				{ database, doing: `${moduleName}: saving ${block.subject}`, work: saveBoth },
				(err, outcome) => {
					if (err) {
						callback(err);
						return;
					}
					const { alreadySaved } = outcome;
					callback('', { schemaBlockRefId: block.schemaBlockRefId, decisionBlockHash, alreadySaved });
				},
			);
		};

		return { saveForgeResult, saveBridgeResult };
	};

module.exports = moduleFunction({ moduleName });
