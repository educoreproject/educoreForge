'use strict';

// judgment-cache.js — the ONE shared, content-addressed EVIDENCE-JUDGMENT cache: every LLM judgment
// a bridge buys is written here AT THE MOMENT IT IS DECIDED, so a killed run resumes for free and a
// decided judgment can never evaporate with the process (p9-judgmentPersistence; ⟪TQ RULING,
// 2026-07-30⟫ "make totally sure that all the results are written to disk as they are decided.
// Losing data is crazy." — a live API-cap kill at judgment 3,300 of 15,620 lost EVERY judgment
// because decisions froze only at run end).
//
// MODELED ON lib/embedding/vectorCache.js DELIBERATELY — same store shape, same config discipline,
// same idempotence story: a judgment is a pure function of (the EXACT rendered prompt text, the
// model that judged it, the renderer version that rendered it), so it need not be isolated per run.
//
// CONTENT-ADDRESSED, WITH THE MODEL AND RENDERER IN THE ADDRESS. The key is
// (promptHash, model, rendererVersion) — NEVER promptHash alone. THE SOUNDNESS INVARIANT: a cache
// hit is only valid because identical rendered evidence + the same model + the same renderer
// version produced it; a key that ignored the model would serve one model's judgment as another's,
// and a key that ignored the renderer version would survive a prompt-construction change the
// rendered bytes happen to mask. Never key on anything less than all three (refuse-by-name below).
// promptHash is sha256 of the EXACT rendered prompt text, computed by lib/content-address
// (blockIdForText) — the caller hashes with THAT one formula, never a second one.
//
// DECIDED-TIME TRUTH, FIRST WRITE WINS. putJudgment is INSERT OR IGNORE across the unique address:
// storing the same (promptHash, model, rendererVersion) twice is a no-op and the FIRST stored
// payload is retained — exactly the freeze discipline one level down (a re-judge of a byte-identical
// prompt that answered differently is LLM non-determinism; the decided-time truth is what replays).
// Reads return only what is present; a miss is an ANSWER ({ judgment: null }), not an error — the
// caller judges the miss live and stores it.
//
// WAL MODE, set at open. A crash mid-run must never take committed judgment rows with it, and the
// disk-truth contract (a row is visible to a FRESH connection the moment putJudgment's callback
// fires) is exactly what WAL's committed-write visibility provides.
//
// THE DATABASE PATH IS REQUIRED AND HAS NO DEFAULT here — the default lives in the caller
// (graphBuilder's actions.js, documented there), the same split vectorCache/embedding-client use.
// A store that must be told where it writes cannot fall through to writing anywhere.
//
// THE LAZY-REQUIRE TRAP. This module requires sqlite-instance at LOAD time, and sqlite-instance
// DESTRUCTURES process.global when its factory is invoked (the `({})` below). So callers on a
// pre-bootstrap path (actions.js) must require THIS module LAZILY — exactly as they already do for
// decision-store and standards-database. A top-level require in a path that runs before
// bootstrapGlobal (e.g. -help) would kill it.
//
// Async style: callback(errString, result); camelCase only; no async/await.

const path = require('path');
const fs = require('fs');
const sqlString = require('sqlstring-sqlite');

const TREE_LIB = path.join(__dirname, '..');
const sqliteInstance = require(path.join(TREE_LIB, 'sqlite-instance', 'sqlite-instance'))({});
const storeReference = require(path.join(TREE_LIB, 'store-reference', 'store-reference'));
const { judgeSummaryRefusal } = require(path.join(TREE_LIB, 'vocabulary', 'vocabulary'));
const { spendCallListViolation } = require(path.join(TREE_LIB, 'spend-ledger', 'spendRecord'));

// The option shape sqlite-instance needs for hand-written SQL: runStatement REFUSES a statement with
// no <!tableName!> substitution tag unless noTableNameOk says the caller means it. (Same as
// vectorCache and decision-store — the schema here is ours, not sqlite-instance's object mapping.)
const RAW_OPTS = { noTableNameOk: true, suppressStatementLog: true };

// PUT_JUDGMENT_RESULT_NAME_LIST — what putJudgment reports (W-B-7, V1-C14, 2026-10-06): stored is true only when THIS put
// inserted the row; alreadyPresent is true when the address was already held (first write wins, nothing written). Both
// are read off the insert's own changes() count, never assumed. Until 2026-10-06 every put answered { stored: true }.
const PUT_JUDGMENT_RESULT_NAME_LIST = Object.freeze(['stored', 'alreadyPresent']);

// judgmentPayloadFault — '' when judgment is a storable decided payload, else why not. putJudgment's checks, shared with
// putSupersedingJudgment (F-4, Build 3) so a superseding answer meets exactly the bar the first answer met.
const judgmentPayloadFault = ({ judgment, who }) => {
	if (!judgment || typeof judgment !== 'object' || Array.isArray(judgment)) {
		return `judgmentCache.${who}: judgment is required and must be a plain object`;
	}
	if (typeof judgment.choice !== 'string' || judgment.choice.trim() === '') {
		return `judgmentCache.${who}: judgment.choice is required and must be a non-empty string (a 1-based candidate ordinal, or 'NONE' for an abstain)`;
	}
	if (typeof judgment.category !== 'string' || judgment.category.trim() === '') {
		return `judgmentCache.${who}: judgment.category is required and must be a non-empty string`;
	}
	if (typeof judgment.rationale !== 'string' || judgment.rationale.trim() === '') {
		return `judgmentCache.${who}: judgment.rationale is required and must be a non-empty string`;
	}
	if (judgment.predicate !== undefined && (typeof judgment.predicate !== 'string' || judgment.predicate.trim() === '')) {
		return `judgmentCache.${who}: judgment.predicate, when present, must be a non-empty string`;
	}
	// W-B-3 (campaign P3): the judge's own numbers ride in the row, so a hit freezes what the fresh judgment froze. Optional
	// (a row written before carries none); when present it is null or the declared shape (vocabulary.judgeSummaryRefusal).
	if (judgment.judgeSummary !== undefined) {
		const summaryRefusal = judgeSummaryRefusal(judgment.judgeSummary);
		if (summaryRefusal) {
			return `judgmentCache.${who}: judgment.${summaryRefusal}`;
		}
	}
	if (judgment.chosenStableId === undefined) {
		return `judgmentCache.${who}: judgment.chosenStableId is required (null for an abstain) — a hit verifies the stored ordinal still names the same candidate through it`;
	}
	return '';
};

// RENDERED_POOL_DIGEST_RE — a supersession's fourth address part: the sha256 hex of the rendered pool (judgeComponent)
const RENDERED_POOL_DIGEST_RE = /^[0-9a-f]{64}$/;

// START OF moduleFunction() ============================================================

const judgmentCache = () => {
	// -----
	// open — the ONLY door. databaseFilePath is required; there is no default and no fallback here.
	const open = ({ databaseFilePath }, callback) => {
		if (!databaseFilePath || typeof databaseFilePath !== 'string') {
			callback(
				`judgmentCache.open: databaseFilePath is REQUIRED and has no default. A caller that ` +
					`does not say where it is writing is a caller that can write anywhere.`,
			);
			return;
		}

		const parentDir = path.dirname(path.resolve(databaseFilePath));
		if (!fs.existsSync(parentDir)) {
			callback(
				`judgmentCache.open: the directory '${parentDir}' does not exist. Refusing to create a ` +
					`database somewhere nobody has prepared.`,
			);
			return;
		}

		sqliteInstance.initDatabaseInstance(databaseFilePath, (initErr, dbInstance) => {
			if (initErr) {
				callback(`judgmentCache.open '${databaseFilePath}': ${initErr}`);
				return;
			}

			// one table handle gives us runStatement/getData; every statement below is hand-written
			// because the schema is ours, not sqlite-instance's object mapping.
			dbInstance.getTable('judgmentCacheOps', RAW_OPTS, (tableErr, tableRef) => {
				if (tableErr) {
					callback(`judgmentCache.open '${databaseFilePath}': ${tableErr}`);
					return;
				}

				const esc = (value) => (value == null ? 'NULL' : sqlString.escape(`${value}`));
				const runSql = (statement, cb) => tableRef.runStatement(statement, RAW_OPTS, cb);
				const getRows = (statement, cb) => tableRef.getData(statement, RAW_OPTS, cb);

				buildSchema({ runSql }, (schemaErr) => {
					if (schemaErr) {
						callback(`judgmentCache.open '${databaseFilePath}': ${schemaErr}`);
						return;
					}
					// ⟪EC3⟫ a DELTA cache opens its stamped reference (lib/store-reference); a standalone cache gets null
					storeReference.openReferenceLayer({ getRows, familyName: 'judgmentCache', databaseFilePath }, (referenceErr, referenceLayer) => {
						if (referenceErr) {
							callback(`judgmentCache.open: ${referenceErr}`);
							return;
						}
						callback('', makeApi({ esc, runSql, getRows, databaseFilePath, referenceLayer }));
					});
				});
			});
		});
	};

	return { open };
};

// -----
// buildSchema — WAL first (the crash-safety mode this store exists for), then CREATE TABLE IF NOT
// EXISTS the one content-addressed table, plus the UNIQUE index that IS the content address
// (promptHash, model, rendererVersion). The unique index is what makes putJudgment idempotent by
// construction: a second insert of the same address collides and is ignored, first write retained.
const buildSchema = ({ runSql }, callback) => {
	runSql(`PRAGMA journal_mode=WAL;`, (walErr) => {
		if (walErr) {
			callback(walErr);
			return;
		}
		runSql(
			`CREATE TABLE IF NOT EXISTS judgmentCacheEntries (
				seq             INTEGER PRIMARY KEY AUTOINCREMENT,
				promptHash      TEXT NOT NULL,
				model           TEXT NOT NULL,
				rendererVersion TEXT NOT NULL,
				judgmentJson    TEXT NOT NULL,
				generation      TEXT,
				createdAt       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
			);`,
			(err) => {
				if (err) {
					callback(err);
					return;
				}
				runSql(
					`CREATE UNIQUE INDEX IF NOT EXISTS judgmentCacheKeyUnique
					 ON judgmentCacheEntries(promptHash, model, rendererVersion);`,
					(indexErr) => {
						if (indexErr) {
							callback(indexErr);
							return;
						}
						// ⟪spend ledger R1, 2026-10-21⟫ THE FILLING SPEND, BESIDE THE KEY. What the call(s) that filled a row cost, so a later
						// hit can say what it saved. A SIDECAR table, deliberately: judgmentCacheEntries, its unique index and the
						// judgmentJson text are untouched, so no key moves and W-B-7's same-answer comparison (which compares
						// judgmentJson) cannot be disturbed by two writers whose token counts differ. Rows written before this
						// table existed have no sidecar row; their hits report savedUsd null, named, never zero.
						runSql(
							`CREATE TABLE IF NOT EXISTS judgmentFillingSpend (
								promptHash               TEXT NOT NULL,
								model                    TEXT NOT NULL,
								rendererVersion          TEXT NOT NULL,
								fillingSpendCallListJson TEXT NOT NULL,
								UNIQUE (promptHash, model, rendererVersion)
							);`,
							(sidecarErr) => {
								if (sidecarErr) {
									callback(sidecarErr);
									return;
								}
								// ⟪F-4, Build 3, 2026-11-30⟫ THE SUPERSESSIONS, BESIDE THE KEY. A cached judgment whose chosen card is not in today's
								// rendered pool (the same prompt text over changed card identities) is re-asked only on the operator's approval, and the
								// new answer is stored HERE, never over the old row: judgmentCacheEntries, its unique index and every row in it stay as
								// they were, and a delta cache can supersede a row that lives in its read-only reference. A row is superseded when a row
								// here names its address; supersededJudgmentJson is the old payload verbatim and createdAt says when. renderedPoolDigest
								// is part of the address, so each pool keeps its own answer.
								runSql(
									`CREATE TABLE IF NOT EXISTS judgmentSupersessions (
										seq                      INTEGER PRIMARY KEY AUTOINCREMENT,
										promptHash               TEXT NOT NULL,
										model                    TEXT NOT NULL,
										rendererVersion          TEXT NOT NULL,
										renderedPoolDigest       TEXT NOT NULL,
										judgmentJson             TEXT NOT NULL,
										supersededJudgmentJson   TEXT NOT NULL,
										fillingSpendCallListJson TEXT,
										generation               TEXT,
										createdAt                TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
										UNIQUE (promptHash, model, rendererVersion, renderedPoolDigest)
									);`,
									(supersessionErr) => callback(supersessionErr || ''),
								);
							},
						);
					},
				);
			},
		);
	});
};

// -----
const makeApi = ({ esc, runSql, getRows, databaseFilePath, referenceLayer }) => {
	// ⟪EC3⟫ a lookup by the unique address: the own store first, the reference when the own store has no row
	const getRowsFromLayers = storeReference.rowsFromLayers({ getRows, referenceLayer });
	// validateKey — the THREE-PART address, refused by name when any part is missing or blank.
	// THE SOUNDNESS INVARIANT lives here: a caller that supplies less than all three parts is a
	// caller that could serve a judgment across a model or renderer boundary. There is no default.
	const validateKey = ({ promptHash, model, rendererVersion } = {}, who) => {
		const parts = { promptHash, model, rendererVersion };
		const badPart = ['promptHash', 'model', 'rendererVersion'].find(
			(oneName) => typeof parts[oneName] !== 'string' || parts[oneName].trim() === '',
		);
		if (badPart) {
			return (
				`judgmentCache.${who}: ${badPart} is required and must be a non-empty string — the cache ` +
				`key is (promptHash, model, rendererVersion), ALL THREE; a hit is only sound because ` +
				`identical rendered evidence + same model + same renderer version. There is no default.`
			);
		}
		return '';
	};

	// -----
	// getJudgment — the cached judgment for this exact (promptHash, model, rendererVersion), or
	// { judgment: null } when absent (a miss is an answer, not an error). On a hit the stored
	// payload is parsed back verbatim, plus its generation/createdAt metadata.
	const getJudgment = ({ promptHash, model, rendererVersion } = {}, callback) => {
		const keyErr = validateKey({ promptHash, model, rendererVersion }, 'getJudgment');
		if (keyErr) {
			callback(keyErr);
			return;
		}
		getRowsFromLayers(
			`SELECT entry.judgmentJson, entry.generation, entry.createdAt, filling.fillingSpendCallListJson
			 FROM judgmentCacheEntries AS entry
			 LEFT JOIN judgmentFillingSpend AS filling
			   ON filling.promptHash=entry.promptHash AND filling.model=entry.model AND filling.rendererVersion=entry.rendererVersion
			 WHERE entry.promptHash=${esc(promptHash)} AND entry.model=${esc(model)}
			   AND entry.rendererVersion=${esc(rendererVersion)} LIMIT 1;`,
			(err, rows) => {
				if (err) {
					callback(err);
					return;
				}
				const row = rows && rows[0];
				if (!row) {
					callback('', { judgment: null }); // absence is an answer; the caller judges live
					return;
				}
				let judgment = null;
				let parseFault = '';
				const attempt = () => {
					judgment = JSON.parse(row.judgmentJson);
				};
				try {
					attempt();
				} catch (parseError) {
					parseFault = parseError.message;
				}
				if (parseFault) {
					callback(
						`judgmentCache.getJudgment: the stored judgment for promptHash ${promptHash} ` +
							`(model ${model}, rendererVersion ${rendererVersion}) is not valid JSON ` +
							`(${parseFault}). The row is corrupt; refusing to return it.`,
					);
					return;
				}
				// the filling spend was validated on its way in; null when the row predates the sidecar
				const fillingSpendCallList = row.fillingSpendCallListJson === null || row.fillingSpendCallListJson === undefined ? null : JSON.parse(row.fillingSpendCallListJson);
				callback('', { judgment, generation: row.generation, createdAt: row.createdAt, fillingSpendCallList });
			},
		);
	};

	// -----
	// putJudgment — store ONE decided judgment idempotently (INSERT OR IGNORE across the unique
	// address; first write wins — decided-time truth). judgment is the full decided payload:
	//   { choice: '<1-based ordinal>' | 'NONE', chosenStableId: <string|null>, category, rationale }
	// choice/rationale are required (a judgment without them is not a judgment); category is
	// required as a string (the discrete ⟪A4⟫ verdict); chosenStableId must be present (null for an
	// abstain) so a hit can VERIFY the ordinal still names the same candidate. predicate is optional:
	// a judge answering under a rule with a predicate slot stores the relation it named (its abstain value
	// on an abstain), and when present it is a non-empty string (phase B3b, 2026-09-28). generation is
	// informational metadata (which pipeline generation bought this judgment), never part of the key.
	// fillingSpendCallList (spend ledger R1): the paid calls that produced this judgment, in spendRecord.js's shape. Optional at this
	// seam — judgeComponent always passes it; a caller that has none writes no sidecar row and its hits report savedUsd null
	const putJudgment = ({ promptHash, model, rendererVersion, generation, judgment, fillingSpendCallList } = {}, callback) => {
		const keyErr = validateKey({ promptHash, model, rendererVersion }, 'putJudgment');
		if (keyErr) {
			callback(keyErr);
			return;
		}
		const payloadFault = judgmentPayloadFault({ judgment, who: 'putJudgment' });
		if (payloadFault) {
			callback(payloadFault);
			return;
		}
		const fillingFault = fillingSpendCallList === undefined ? '' : spendCallListViolation(fillingSpendCallList);
		if (fillingFault) {
			callback(`judgmentCache.putJudgment: the filling ${fillingFault}`);
			return;
		}
		const insertJudgment = insertJudgmentFor({ promptHash, model, rendererVersion, generation, judgment, fillingSpendCallList }, callback);
		// ⟪EC3⟫ an address the reference already holds is first-written THERE: a delta stores nothing, exactly as the own store
		// answers a held address (alreadyPresent, nothing written)
		if (referenceLayer) {
			referenceLayer.getReferenceRows(
				`SELECT promptHash FROM judgmentCacheEntries WHERE promptHash=${esc(promptHash)} AND model=${esc(model)} AND rendererVersion=${esc(rendererVersion)} LIMIT 1;`,
				(referenceErr, referenceRows) => {
					if (referenceErr) {
						callback(`judgmentCache.putJudgment: ${referenceErr}`);
						return;
					}
					if (referenceRows.length > 0) {
						callback('', { stored: false, alreadyPresent: true });
						return;
					}
					insertJudgment();
				},
			);
			return;
		}
		insertJudgment();
	};

	// insertJudgmentFor — the own-store insert of putJudgment, built by putJudgment over its own arguments
	const insertJudgmentFor = ({ promptHash, model, rendererVersion, generation, judgment, fillingSpendCallList }, callback) => () => {
		runSql(
			`INSERT OR IGNORE INTO judgmentCacheEntries
			 (promptHash, model, rendererVersion, judgmentJson, generation)
			 VALUES (${esc(promptHash)}, ${esc(model)}, ${esc(rendererVersion)},
			         ${esc(JSON.stringify(judgment))}, ${esc(generation == null ? null : generation)});`,
			(err) => {
				if (err) {
					callback(`judgmentCache.putJudgment: ${err}`);
					return;
				}
				// better-sqlite3 is synchronous on one connection, so changes() here is this INSERT's own count
				getRows('SELECT changes() AS changeCount;', (changesErr, rows) => {
					if (changesErr) {
						callback(`judgmentCache.putJudgment: changes() failed after the insert: ${changesErr}`);
						return;
					}
					const changeCount = Number(rows[0].changeCount);
					const putResult = { stored: changeCount === 1, alreadyPresent: changeCount === 0 };
					// the first writer's spend stays with the first writer's answer (INSERT OR IGNORE, like the row itself)
					if (fillingSpendCallList === undefined) {
						callback('', putResult);
						return;
					}
					runSql(
						`INSERT OR IGNORE INTO judgmentFillingSpend (promptHash, model, rendererVersion, fillingSpendCallListJson)
						 VALUES (${esc(promptHash)}, ${esc(model)}, ${esc(rendererVersion)}, ${esc(JSON.stringify(fillingSpendCallList))});`,
						(sidecarErr) => {
							if (sidecarErr) {
								callback(`judgmentCache.putJudgment: the judgment was stored but its filling spend was not: ${sidecarErr}`);
								return;
							}
							callback('', putResult);
						},
					);
				});
			},
		);
	};

	// -----
	// ⟪F-4, Build 3, 2026-11-30⟫ the supersessions (see buildSchema). Read and written in THIS store only: a delta cache records
	// its own supersessions, and its reference, opened read-only, is never asked for them.
	// supersessionAddressFault — the four-part address: the cache's three, plus the digest of the pool the answer was given over
	const supersessionAddressFault = ({ promptHash, model, rendererVersion, renderedPoolDigest }, who) => validateKey({ promptHash, model, rendererVersion }, who) || (typeof renderedPoolDigest === 'string' && RENDERED_POOL_DIGEST_RE.test(renderedPoolDigest) ? '' : `judgmentCache.${who}: renderedPoolDigest is ${JSON.stringify(renderedPoolDigest)}; a supersession is addressed by the sha256 hex of the rendered pool it answered over. There is no default.`);
	const supersessionFromRow = (row, who, rowDone) => {
		const parsedByName = {};
		let parseFault = '';
		const attempt = () => {
			parsedByName.judgment = JSON.parse(row.judgmentJson);
			parsedByName.supersededJudgment = JSON.parse(row.supersededJudgmentJson);
			parsedByName.fillingSpendCallList = row.fillingSpendCallListJson === null || row.fillingSpendCallListJson === undefined ? null : JSON.parse(row.fillingSpendCallListJson);
		};
		try {
			attempt();
		} catch (parseError) {
			parseFault = parseError.message;
		}
		if (parseFault) {
			rowDone(`judgmentCache.${who}: the supersession for promptHash ${row.promptHash} (pool ${row.renderedPoolDigest}) is not valid JSON (${parseFault}). The row is corrupt; refusing to return it.`);
			return;
		}
		rowDone('', { renderedPoolDigest: row.renderedPoolDigest, judgment: parsedByName.judgment, supersededJudgment: parsedByName.supersededJudgment, fillingSpendCallList: parsedByName.fillingSpendCallList, generation: row.generation, createdAt: row.createdAt });
	};

	// getSupersedingJudgment — the answer stored for this address over this pool, or { judgment: null } (absence is an answer)
	const getSupersedingJudgment = ({ promptHash, model, rendererVersion, renderedPoolDigest } = {}, callback) => {
		const addressFault = supersessionAddressFault({ promptHash, model, rendererVersion, renderedPoolDigest }, 'getSupersedingJudgment');
		if (addressFault) {
			callback(addressFault);
			return;
		}
		getRows(
			`SELECT * FROM judgmentSupersessions WHERE promptHash=${esc(promptHash)} AND model=${esc(model)} AND rendererVersion=${esc(rendererVersion)} AND renderedPoolDigest=${esc(renderedPoolDigest)} LIMIT 1;`,
			(err, rows) => {
				if (err) {
					callback(`judgmentCache.getSupersedingJudgment: ${err}`);
					return;
				}
				if (!rows || rows.length === 0) {
					callback('', { judgment: null });
					return;
				}
				supersessionFromRow(rows[0], 'getSupersedingJudgment', callback);
			},
		);
	};

	// putSupersedingJudgment — store the answer that supersedes supersededJudgment for this pool. INSERT OR IGNORE across the
	// four-part address, first write wins, reported as putJudgment reports ({ stored, alreadyPresent }).
	const putSupersedingJudgment = ({ promptHash, model, rendererVersion, renderedPoolDigest, generation, judgment, supersededJudgment, fillingSpendCallList } = {}, callback) => {
		const addressFault = supersessionAddressFault({ promptHash, model, rendererVersion, renderedPoolDigest }, 'putSupersedingJudgment');
		if (addressFault) {
			callback(addressFault);
			return;
		}
		const payloadFault = judgmentPayloadFault({ judgment, who: 'putSupersedingJudgment' });
		if (payloadFault) {
			callback(payloadFault);
			return;
		}
		if (!supersededJudgment || typeof supersededJudgment !== 'object' || Array.isArray(supersededJudgment)) {
			callback('judgmentCache.putSupersedingJudgment: supersededJudgment is required: the old payload, verbatim, so the record says what it replaced');
			return;
		}
		const fillingFault = fillingSpendCallList === undefined ? '' : spendCallListViolation(fillingSpendCallList);
		if (fillingFault) {
			callback(`judgmentCache.putSupersedingJudgment: the filling ${fillingFault}`);
			return;
		}
		runSql(
			`INSERT OR IGNORE INTO judgmentSupersessions
			 (promptHash, model, rendererVersion, renderedPoolDigest, judgmentJson, supersededJudgmentJson, fillingSpendCallListJson, generation)
			 VALUES (${esc(promptHash)}, ${esc(model)}, ${esc(rendererVersion)}, ${esc(renderedPoolDigest)}, ${esc(JSON.stringify(judgment))},
			         ${esc(JSON.stringify(supersededJudgment))}, ${esc(fillingSpendCallList === undefined ? null : JSON.stringify(fillingSpendCallList))}, ${esc(generation == null ? null : generation)});`,
			(err) => {
				if (err) {
					callback(`judgmentCache.putSupersedingJudgment: ${err}`);
					return;
				}
				getRows('SELECT changes() AS changeCount;', (changesErr, rows) => {
					if (changesErr) {
						callback(`judgmentCache.putSupersedingJudgment: changes() failed after the insert: ${changesErr}`);
						return;
					}
					const changeCount = Number(rows[0].changeCount);
					callback('', { stored: changeCount === 1, alreadyPresent: changeCount === 0 });
				});
			},
		);
	};

	// listSupersessions — every supersession of one cache address, oldest first: what each replaced, by what, and when
	const listSupersessions = ({ promptHash, model, rendererVersion } = {}, callback) => {
		const keyErr = validateKey({ promptHash, model, rendererVersion }, 'listSupersessions');
		if (keyErr) {
			callback(keyErr);
			return;
		}
		getRows(`SELECT * FROM judgmentSupersessions WHERE promptHash=${esc(promptHash)} AND model=${esc(model)} AND rendererVersion=${esc(rendererVersion)} ORDER BY seq;`, (err, rows) => {
			if (err) {
				callback(`judgmentCache.listSupersessions: ${err}`);
				return;
			}
			const supersessionList = [];
			const nextRow = (rowIndex) => {
				if (rowIndex >= rows.length) {
					callback('', supersessionList);
					return;
				}
				supersessionFromRow(rows[rowIndex], 'listSupersessions', (rowErr, supersession) => {
					if (rowErr) {
						callback(rowErr);
						return;
					}
					supersessionList.push(supersession);
					nextRow(rowIndex + 1);
				});
			};
			nextRow(0);
		});
	};

	return {
		databaseFilePath,
		getJudgment,
		putJudgment,
		getSupersedingJudgment,
		putSupersedingJudgment,
		listSupersessions,
	};
};

// END OF moduleFunction() ============================================================

judgmentCache.PUT_JUDGMENT_RESULT_NAME_LIST = PUT_JUDGMENT_RESULT_NAME_LIST;

module.exports = judgmentCache;
