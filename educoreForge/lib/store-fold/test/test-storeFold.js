#!/usr/bin/env node
'use strict';

// test-storeFold.js — gate for odite P7 (ARDENT_PEACOCK for GENTEEL_POSY, 2026-12-06): -foldStore --orderByCreatedAt=true lets a
// decision block that is PLAINLY NEWER resolve an order conflict, and nothing else does. Hermetic: throwaway stores under the OS
// temp directory, their decisionBlocks table declared by the owning module (lib/decision-store), no network.
//
// THE RULE UNDER TEST (lib/store-fold/store-fold.js creationTimeVerdictFor): when the source is NOT a delta of the target and the
// target already holds a block for a pair, the conflict is resolved ONLY when the target's latest block for the pair and every
// source block for it that the target lacks carry a parseable createdAt, every one of those source blocks is STRICTLY later than the
// target's latest, and the source's seq order agrees with their createdAt order (so the new seqs land in creation order).
//
// PROVES:
//   (a) strictly newer, flag on: resolved (0 order conflicts, 1 resolved, both timestamps named), and after --apply the new block
//       is the pair's latest by seq; the live shape is mirrored: the source also holds the target's own block (an overlap row)
//   (b) the same stores without the flag: refused exactly as before P7, and the plan carries no P7 field (byte-identical shape)
//   (c) an EQUAL timestamp: refused, named
//   (d) a source block OLDER than the target's latest: refused, named
//   (e) a missing timestamp on the SOURCE side: refused, named
//   (f) a missing timestamp on the TARGET side: refused, named
//   (g) a mixed pair (one source block newer, one older): refused, named
//   (h) an unparseable timestamp (a time-zone offset): refused, named
//   (i) source seq order that disagrees with createdAt order: refused, named
//   (j) a flag value that is not a boolean: planFold refuses by name
// RED TWINS, each observed red: strictlyLaterLoosened (c: '>' becomes '>='), flagIgnored (b: the rule runs without the flag),
// missingTimeAccepted (f: an absent createdAt parses as the epoch, so an untimed target latest is 'older' than everything), mixedPairAccepted (g: 'every' becomes 'any'),
// seqOrderUnchecked (i), flagValueUnchecked (j).

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: -foldStore resolves an order conflict by creation time only when the source is plainly newer
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     Hermetic: throwaway stores under the OS temp directory; nothing outside them is read or written.
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { loadWithMutations } = require('../../forge-framework/test/testSupport/moduleDouble');

const LIB_DIR = path.join(__dirname, '..', '..');
const STORE_FOLD_MODULE_PATH = path.join(LIB_DIR, 'store-fold', 'store-fold.js');
const decisionStore = require(path.join(LIB_DIR, 'decision-store', 'decision-store.js'));
const storeFoldFor = (mutationList) => (mutationList.length > 0 ? loadWithMutations({ modulePath: STORE_FOLD_MODULE_PATH, mutationList }) : require(STORE_FOLD_MODULE_PATH));

const scratchRootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'edfStoreFold-'));
let scratchSequence = 0;
const freshDirPath = () => {
	scratchSequence += 1;
	const dirPath = path.join(scratchRootPath, `case${scratchSequence}`);
	fs.mkdirSync(dirPath);
	return dirPath;
};

const GATE_PAIR_TEXT = 'ceds@gate::gateSource@1::gatePlugin::authored';
const TARGET_LATEST_HASH = 'targetLatestBlockHash';

// openSchema — the decisionBlocks table declared by its OWNING module, never by the gate
const openSchema = (databaseFilePath, done) => decisionStore().open({ databaseFilePath }, (openErr) => setImmediate(() => done(openErr || '')));
const insertBlockList = (databaseFilePath, blockList) => {
	const connection = new Database(databaseFilePath);
	const insertStatement = connection.prepare('INSERT INTO decisionBlocks (decisionBlockHash, pairKey, frozenText, createdAt) VALUES (?, ?, ?, ?)');
	blockList.forEach((oneBlock) => insertStatement.run(oneBlock.decisionBlockHash, GATE_PAIR_TEXT, Buffer.from(`frozen ${oneBlock.decisionBlockHash}`), oneBlock.createdAt));
	connection.close();
};
const latestHashFor = (databaseFilePath) => {
	const connection = new Database(databaseFilePath, { readonly: true, fileMustExist: true });
	const latestRow = connection.prepare('SELECT seq, decisionBlockHash FROM decisionBlocks WHERE pairKey = ? ORDER BY seq DESC LIMIT 1').get(GATE_PAIR_TEXT);
	connection.close();
	return latestRow ? `${latestRow.decisionBlockHash}@seq${latestRow.seq}` : 'none';
};

// buildFoldCase — a target holding an older block for the gate pair (createdAt = targetLatestCreatedAt) and a source (NOT a delta)
// holding that very block (the overlap row of the live case) followed by newSourceBlockList, in that seq order
const buildFoldCase = ({ targetLatestCreatedAt, newSourceBlockList }, callback) => {
	const dirPath = freshDirPath();
	const targetFilePath = path.join(dirPath, 'record.sqlite3');
	const sourceFilePath = path.join(dirPath, 'source.sqlite3');
	openSchema(targetFilePath, (targetErr) => {
		openSchema(sourceFilePath, (sourceErr) => {
			if (targetErr || sourceErr) {
				callback(`setup: ${targetErr || sourceErr}`);
				return;
			}
			insertBlockList(targetFilePath, [{ decisionBlockHash: 'targetEarlierBlockHash', createdAt: '2026-10-01 09:00:00' }, { decisionBlockHash: TARGET_LATEST_HASH, createdAt: targetLatestCreatedAt }]);
			insertBlockList(sourceFilePath, [{ decisionBlockHash: TARGET_LATEST_HASH, createdAt: targetLatestCreatedAt }].concat(newSourceBlockList));
			callback('', { dirPath, targetFilePath, sourceFilePath });
		});
	});
};

const decisionPlanOf = (planned) => (planned.plan ? planned.plan.tablePlanList.find((tablePlan) => tablePlan.tableName === 'decisionBlocks') : null);
const LEGACY_TABLE_PLAN_FIELD_TEXT = 'tableName,familyName,sourceRowCount,targetTablePresent,targetRowCountBefore,missingCount,overlapCount,conflictCount,conflictExampleList,orderConflictCount,orderConflictExampleList';
const LEGACY_PLAN_FIELD_TEXT = 'sourceFilePath,targetFilePath,orderThreshold,tablePlanList,conflictTotal,missingTotal';

// refusedCaseJudge — a case the flag must NOT resolve: one order conflict, none resolved, the reason named by refusalPattern
const refusedCaseJudge = (caseSpec, refusalPattern) => (mutationList, done) => {
	const storeFold = storeFoldFor(mutationList);
	buildFoldCase(caseSpec, (setupErr, foldCase) => {
		if (setupErr) {
			done({ pass: false, detail: setupErr });
			return;
		}
		const planned = storeFold.planFold({ sourceFilePath: foldCase.sourceFilePath, targetFilePath: foldCase.targetFilePath, orderByCreatedAt: true });
		const decisionPlan = decisionPlanOf(planned);
		if (!decisionPlan) {
			done({ pass: false, detail: `plan: ${planned.error}` });
			return;
		}
		const exampleText = decisionPlan.orderConflictExampleList.join(' | ');
		done({
			pass: decisionPlan.orderConflictCount === 1 && decisionPlan.orderConflictResolvedByCreationTimeCount === 0 && planned.plan.conflictTotal === 1 && refusalPattern.test(exampleText),
			detail: `order conflicts ${decisionPlan.orderConflictCount}, resolved by creation time ${decisionPlan.orderConflictResolvedByCreationTimeCount}, conflictTotal ${planned.plan.conflictTotal}: ${exampleText}`,
		});
	});
};

const conjunctJudgeByRefId = {
	a_strictlyNewerResolved: (mutationList, done) => {
		const storeFold = storeFoldFor(mutationList);
		buildFoldCase({ targetLatestCreatedAt: '2026-10-23 14:21:57', newSourceBlockList: [{ decisionBlockHash: 'sourceNewBlockHash', createdAt: '2026-12-04 15:25:49' }] }, (setupErr, foldCase) => {
			if (setupErr) {
				done({ pass: false, detail: setupErr });
				return;
			}
			const planned = storeFold.planFold({ sourceFilePath: foldCase.sourceFilePath, targetFilePath: foldCase.targetFilePath, orderByCreatedAt: true });
			const decisionPlan = decisionPlanOf(planned);
			if (!decisionPlan) {
				done({ pass: false, detail: `plan: ${planned.error}` });
				return;
			}
			const resolvedText = (decisionPlan.orderConflictResolvedByCreationTimeExampleList || []).join(' | ');
			storeFold.applyFold({ plan: planned.plan, ensureTargetSchema: (familyNameList, schemaDone) => openSchema(foldCase.targetFilePath, schemaDone) }, (applyErr) => {
				setImmediate(() => {
					const latestAfter = latestHashFor(foldCase.targetFilePath);
					done({
						pass:
							!applyErr &&
							decisionPlan.missingCount === 1 &&
							decisionPlan.overlapCount === 1 &&
							decisionPlan.orderConflictCount === 0 &&
							decisionPlan.orderConflictResolvedByCreationTimeCount === 1 &&
							planned.plan.conflictTotal === 0 &&
							planned.plan.resolvedByCreationTimeTotal === 1 &&
							/2026-12-04 15:25:49/.test(resolvedText) &&
							/2026-10-23 14:21:57/.test(resolvedText) &&
							latestAfter === 'sourceNewBlockHash@seq3',
						detail: `missing ${decisionPlan.missingCount}, overlap ${decisionPlan.overlapCount}, order conflicts ${decisionPlan.orderConflictCount}, resolved ${decisionPlan.orderConflictResolvedByCreationTimeCount} (${resolvedText}); apply ${applyErr || 'APPLIED'}; latest after ${latestAfter}`,
					});
				});
			});
		});
	},
	b_withoutFlagRefusedAsBefore: (mutationList, done) => {
		const storeFold = storeFoldFor(mutationList);
		buildFoldCase({ targetLatestCreatedAt: '2026-10-23 14:21:57', newSourceBlockList: [{ decisionBlockHash: 'sourceNewBlockHash', createdAt: '2026-12-04 15:25:49' }] }, (setupErr, foldCase) => {
			if (setupErr) {
				done({ pass: false, detail: setupErr });
				return;
			}
			const planned = storeFold.planFold({ sourceFilePath: foldCase.sourceFilePath, targetFilePath: foldCase.targetFilePath });
			const decisionPlan = decisionPlanOf(planned);
			if (!decisionPlan) {
				done({ pass: false, detail: `plan: ${planned.error}` });
				return;
			}
			const exampleText = decisionPlan.orderConflictExampleList.join(' | ');
			const tablePlanFieldText = Object.keys(decisionPlan).join(',');
			const planFieldText = Object.keys(planned.plan).join(',');
			done({
				pass:
					decisionPlan.orderConflictCount === 1 &&
					planned.plan.conflictTotal === 1 &&
					exampleText === `pairKey '${GATE_PAIR_TEXT}': the target already holds its block seq 2 and the source is not a delta of this target, so which is later is unknown` &&
					tablePlanFieldText === LEGACY_TABLE_PLAN_FIELD_TEXT &&
					planFieldText === LEGACY_PLAN_FIELD_TEXT,
				detail: `order conflicts ${decisionPlan.orderConflictCount}; example: ${exampleText}; table plan fields ${tablePlanFieldText}; plan fields ${planFieldText}`,
			});
		});
	},
	c_equalTimeRefused: refusedCaseJudge({ targetLatestCreatedAt: '2026-10-23 14:21:57', newSourceBlockList: [{ decisionBlockHash: 'sourceEqualBlockHash', createdAt: '2026-10-23 14:21:57' }] }, /NOT resolved by creation time: source block seq 2 was created '2026-10-23 14:21:57', EQUAL to/),
	d_olderSourceRefused: refusedCaseJudge({ targetLatestCreatedAt: '2026-10-23 14:21:57', newSourceBlockList: [{ decisionBlockHash: 'sourceOlderBlockHash', createdAt: '2026-10-20 08:00:00' }] }, /NOT resolved by creation time: source block seq 2 was created '2026-10-20 08:00:00', EARLIER than/),
	e_missingSourceTimeRefused: refusedCaseJudge({ targetLatestCreatedAt: '2026-10-23 14:21:57', newSourceBlockList: [{ decisionBlockHash: 'sourceUntimedBlockHash', createdAt: null }] }, /NOT resolved by creation time: source block seq 2 has no parseable createdAt \(got null\)/),
	f_missingTargetTimeRefused: refusedCaseJudge({ targetLatestCreatedAt: null, newSourceBlockList: [{ decisionBlockHash: 'sourceNewBlockHash', createdAt: '2026-12-04 15:25:49' }] }, /NOT resolved by creation time: the target's latest block \(seq 2\) has no parseable createdAt \(got null\)/),
	g_mixedPairRefused: refusedCaseJudge(
		{ targetLatestCreatedAt: '2026-10-23 14:21:57', newSourceBlockList: [{ decisionBlockHash: 'sourceOlderBlockHash', createdAt: '2026-10-22 10:00:00' }, { decisionBlockHash: 'sourceNewBlockHash', createdAt: '2026-12-04 15:25:49' }] },
		/NOT resolved by creation time: source block seq 2 was created '2026-10-22 10:00:00', EARLIER than/,
	),
	h_unparseableTimeRefused: refusedCaseJudge({ targetLatestCreatedAt: '2026-10-23 14:21:57', newSourceBlockList: [{ decisionBlockHash: 'sourceOffsetBlockHash', createdAt: '2026-12-04T15:25:49+05:00' }] }, /NOT resolved by creation time: source block seq 2 has no parseable createdAt \(got '2026-12-04T15:25:49\+05:00'\)/),
	i_seqOrderDisagreesRefused: refusedCaseJudge(
		{ targetLatestCreatedAt: '2026-10-23 14:21:57', newSourceBlockList: [{ decisionBlockHash: 'sourceLaterBlockHash', createdAt: '2026-12-05 10:00:00' }, { decisionBlockHash: 'sourceEarlierBlockHash', createdAt: '2026-12-04 10:00:00' }] },
		/NOT resolved by creation time: the source's seq order disagrees with its createdAt order \(seq 2 created '2026-12-05 10:00:00' precedes seq 3 created '2026-12-04 10:00:00'\)/,
	),
	j_flagValueRefusedByName: (mutationList, done) => {
		const storeFold = storeFoldFor(mutationList);
		buildFoldCase({ targetLatestCreatedAt: '2026-10-23 14:21:57', newSourceBlockList: [{ decisionBlockHash: 'sourceNewBlockHash', createdAt: '2026-12-04 15:25:49' }] }, (setupErr, foldCase) => {
			if (setupErr) {
				done({ pass: false, detail: setupErr });
				return;
			}
			const planned = storeFold.planFold({ sourceFilePath: foldCase.sourceFilePath, targetFilePath: foldCase.targetFilePath, orderByCreatedAt: 'true' });
			done({ pass: /orderByCreatedAt must be true or false when given \(got 'true', a string\)/.test(String(planned.error)), detail: `planFold with orderByCreatedAt 'true' (a string): ${planned.error || 'NOT REFUSED'}` });
		});
	},
};

const TWIN_LIST = [
	{ conjunctRefId: 'c_equalTimeRefused', twinName: 'strictlyLaterLoosened', mutationList: [{ modulePath: STORE_FOLD_MODULE_PATH, find: 'const notLaterRow = pendingSourceRowList.find((oneRow) => !(oneRow.creationMilliseconds > targetLatestMilliseconds));', replace: 'const notLaterRow = pendingSourceRowList.find((oneRow) => !(oneRow.creationMilliseconds >= targetLatestMilliseconds));' }] },
	{ conjunctRefId: 'b_withoutFlagRefusedAsBefore', twinName: 'flagIgnored', mutationList: [{ modulePath: STORE_FOLD_MODULE_PATH, find: 'const creationTimeRuleInForce = orderByCreatedAt === true;', replace: 'const creationTimeRuleInForce = true;' }] },
	{ conjunctRefId: 'f_missingTargetTimeRefused', twinName: 'missingTimeAccepted', mutationList: [{ modulePath: STORE_FOLD_MODULE_PATH, find: "	if (typeof creationTimeText !== 'string') {\n		return null;\n	}", replace: "	if (typeof creationTimeText !== 'string') {\n		return 0;\n	}" }] },
	{ conjunctRefId: 'g_mixedPairRefused', twinName: 'mixedPairAccepted', mutationList: [{ modulePath: STORE_FOLD_MODULE_PATH, find: 'const notLaterRow = pendingSourceRowList.find((oneRow) => !(oneRow.creationMilliseconds > targetLatestMilliseconds));', replace: 'const notLaterRow = pendingSourceRowList.every((oneRow) => !(oneRow.creationMilliseconds > targetLatestMilliseconds)) ? pendingSourceRowList[0] : undefined;' }] },
	{ conjunctRefId: 'i_seqOrderDisagreesRefused', twinName: 'seqOrderUnchecked', mutationList: [{ modulePath: STORE_FOLD_MODULE_PATH, find: 'const outOfOrderIndex = pendingSourceRowList.findIndex((oneRow, rowIndex) => rowIndex > 0 && oneRow.creationMilliseconds < pendingSourceRowList[rowIndex - 1].creationMilliseconds);', replace: 'const outOfOrderIndex = -1;' }] },
	{ conjunctRefId: 'j_flagValueRefusedByName', twinName: 'flagValueUnchecked', mutationList: [{ modulePath: STORE_FOLD_MODULE_PATH, find: "if (orderByCreatedAt !== undefined && typeof orderByCreatedAt !== 'boolean') {", replace: 'if (false) {' }] },
];

const refIdList = Object.keys(conjunctJudgeByRefId);
// runSequence — each step's completion taken ONCE and continued on a fresh tick (a decision-store callback runs inside
// sqlite-instance's own try/catch; anything the next step threw would otherwise be caught there and the callback called again)
const runSequence = (stepList, whenDone) => {
	const nextStep = (stepIndex) => {
		if (stepIndex >= stepList.length) {
			setImmediate(whenDone);
			return;
		}
		let stepFinished = false;
		stepList[stepIndex](() => {
			if (stepFinished) {
				throw new Error(`${moduleName}: step ${stepIndex} completed TWICE`);
			}
			stepFinished = true;
			setImmediate(() => nextStep(stepIndex + 1));
		});
	};
	nextStep(0);
};
harness.section('BASELINE — the real module passes every conjunct');
runSequence(
	refIdList.map((oneRefId) => (stepDone) => conjunctJudgeByRefId[oneRefId]([], (verdict) => { harness.ok(`${oneRefId} PASS`, verdict.pass, verdict.detail); harness.note(`${oneRefId}: ${verdict.detail}`); stepDone(); })),
	() => {
		harness.section('THE TWIN SWEEP — each twin OBSERVED RED (the module compiled in memory with one named mutation)');
		runSequence(
			TWIN_LIST.map((oneTwin) => (stepDone) => {
				conjunctJudgeByRefId[oneTwin.conjunctRefId](oneTwin.mutationList, (verdict) => {
					harness.ok(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !verdict.pass, verdict.detail);
					harness.note(`RED-OBSERVED ${oneTwin.conjunctRefId} twin='${oneTwin.twinName}' → ${verdict.pass ? 'STILL PASSING' : 'FAIL'}: ${verdict.detail}`);
					stepDone();
				});
			}),
			() => {
				fs.rmSync(scratchRootPath, { recursive: true, force: true });
				harness.report();
			},
		);
	},
);
