#!/usr/bin/env node
'use strict';

// test-judgeCacheCardChange.js — F-4 (deep review 2026-11-21, R08-B1): a cached judgment whose chosen card is no
// longer in today's rendered pool. judgeOne against a REAL judgment-cache file in a temp directory and a transport
// double for the judge (no wire, no spend).
//
// PROVES:
//   SECTION 1 — controls: a hit whose card IS in the pool asks nothing; a plain miss asks once and stores one row.
//   SECTION 2 — the cache key is byte-identical to the one computed on main before this build (a pinned literal).
//   SECTION 3 — an UNAPPROVED stale hit is refused by name and asks nothing (the paid re-ask is never automatic).
//   SECTION 4 — an APPROVED stale hit is a miss: asked once, the new answer is delivered and stored beside the old
//     row as a supersession, the old row reads back byte-identical, the spend reaches spendRecordList, and the
//     result says staleHitReasked. A second judging of the same question under the same pool is then served from
//     the supersession and asks nothing.
//   SECTION 5 — R08-B2: alreadyPresent with the same answer in other words delivers the stored judgment; a different
//     answer still halts.
//   SECTION 6 — a non-boolean staleHitReaskApproved is refused by name.
//   SECTION 7 — the toy bridge end to end on a real cache file: the pre-pass refuses (count, price, flag; nothing asked),
//     a wrong count is refused, an exact approval re-asks only the stale hits (counted as staleHitReasked, spend
//     reaches the report, judgmentCacheEntries byte-identical), and the next run is served from the supersessions
//     and freezes the same decision block.
//   SECTION 8 — a toy bridge prompt, its user prompt bytes and its cache address, pinned from c5fcbf47.
//
// Run: node lib/bridge-framework/test/test-judgeCacheCardChange.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- F-4: a stale judgment-cache hit (chosen card absent from today's pool)

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

EXIT STATUS
     0 every assertion passed and the suite reached its report;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const qt = require('qtools-functional-library'); // eslint-disable-line no-unused-vars
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();

const judgeComponentLib = require('../judgeComponent');
const judgmentCacheModule = require('../../judgment-cache/judgment-cache')();

// a dropped callback must fail the suite, never exit 0 unseen (COMMON section 4)
let reportReached = false;
process.on('exit', (exitCode) => {
	if (!reportReached && exitCode === 0) {
		process.stderr.write(`${moduleName}: the suite never reached its report (a callback was dropped)\n`);
		process.exitCode = 1;
	}
});

const scratchDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'judgeCacheCardChange-'));
const judgmentCacheFilePath = path.join(scratchDirPath, 'judgmentCache.sqlite3');

const RENDERER_VERSION = 'evidenceRenderer-test-v1';
const SYSTEM_PROMPT = 'You are matching a source element to hub cards.';
const USER_PROMPT = 'Source element: Student Birth Date.\n[1] Birth Date — the date a person was born\n[2] Enrollment Date — the date a student enrolled';
const promptHashOf = (promptText) => crypto.createHash('sha256').update(promptText).digest('hex');

// the same rendered text (identifiers are blinded from it) over two card identities: yesterday's hub and today's
const YESTERDAY_POOL = ['hubV1:card/birthDate', 'hubV1:card/enrollmentDate'];
const TODAY_POOL = ['hubV2:card/birthDate', 'hubV2:card/enrollmentDate'];
const questionFor = (renderedPoolStableIdList) => ({
	systemPrompt: SYSTEM_PROMPT,
	userPrompt: USER_PROMPT,
	promptHash: promptHashOf(`${SYSTEM_PROMPT}\n${USER_PROMPT}`),
	renderedPoolStableIdList,
	choiceEnum: ['1', '2', 'NONE'],
	rendererVersion: RENDERER_VERSION,
	judgePredicateRule: 'categoryTable-v1',
});

// the transport double: answers ordinal 1 with a rationale that names the pick, reports one priced call
const makeJudgeDouble = () => {
	const judgeDouble = {
		callCount: 0,
		name: 'fakeProvider',
		model: 'fakeProvider:judge-v1',
		maxConcurrency: 1,
		rerank: (unusedRequest, rerankDone) => {
			judgeDouble.callCount += 1;
			rerankDone('', { choice: '1', category: 'strong', rationale: 'Birth Date means the same thing as Student Birth Date', model: judgeDouble.model, attempts: 1, usage: null, spendCallList: [{ provider: 'fakeProvider', model: 'judge-v1', inputTokens: 1000, outputTokens: 100 }], latencyMs: 5 });
		},
	};
	return judgeDouble;
};
const spendPricer = Object.freeze({ usdFor: ({ inputTokens, outputTokens }) => ({ usd: (inputTokens + outputTokens) / 1000000 }) });
const matchForensics = { recordList: [], appendRecord: ({ record }, appended) => { matchForensics.recordList.push(record); appended(''); } };

const judgeWith = ({ question, judgeDouble, judgmentCache, staleHitReaskApproved }, judged) =>
	judgeComponentLib.judgeOne(
		{ question, judgeClient: judgeDouble, judgmentCache, matchForensics, budget: { maxJudgmentCount: 10, judgmentCountSoFar: 0 }, pairKey: 'testHub::testSource', generation: 'test-generation', reaskPromptRefusalFor: () => '', judgeConfigCacheDigest: null, spendPricer, staleHitReaskApproved },
		judged,
	);

// the row the cache holds for the question, read back raw
const storedRowJsonFor = (judgmentCache, question, storedRowDone) =>
	judgmentCache.getJudgment({ promptHash: question.promptHash, model: 'fakeProvider:judge-v1', rendererVersion: RENDERER_VERSION }, (getError, stored) => storedRowDone(getError, stored && stored.judgment ? JSON.stringify(stored.judgment) : null));

const taskList = new taskListPlus();

taskList.push((args, next) => {
	judgmentCacheModule.open({ databaseFilePath: judgmentCacheFilePath }, (openError, judgmentCache) => next(openError, { ...args, judgmentCache }));
});

// SECTION 1 — controls, both as today
taskList.push((args, next) => {
	harness.section('SECTION 1 — controls: a plain miss asks once; a hit whose card is in the pool asks nothing');
	const missDouble = makeJudgeDouble();
	judgeWith({ question: questionFor(YESTERDAY_POOL), judgeDouble: missDouble, judgmentCache: args.judgmentCache }, (missError, missJudged) => {
		harness.accepts('a plain miss is judged', missError ? [missError] : []);
		harness.equal('a plain miss asks the judge once', missDouble.callCount, 1);
		harness.equal('a plain miss delivers the card at ordinal 1 of the pool it was asked over', missJudged && missJudged.chosenCardStableId, YESTERDAY_POOL[0]);
		const hitDouble = makeJudgeDouble();
		judgeWith({ question: questionFor(YESTERDAY_POOL), judgeDouble: hitDouble, judgmentCache: args.judgmentCache }, (hitError, hitJudged) => {
			harness.accepts('a valid hit is served', hitError ? [hitError] : []);
			harness.equal('a valid hit asks the judge zero times', hitDouble.callCount, 0);
			harness.ok('a valid hit says cacheHit', hitJudged && hitJudged.cacheHit === true, JSON.stringify(hitJudged && hitJudged.cacheHit));
			storedRowJsonFor(args.judgmentCache, questionFor(YESTERDAY_POOL), (rowError, yesterdayRowJson) => next(rowError, { ...args, yesterdayRowJson }));
		});
	});
});

// SECTION 2 — the key literal, computed on main (c5fcbf47) before this build
taskList.push((args, next) => {
	harness.section('SECTION 2 — the cache key for an unchanged prompt is byte-identical to main');
	const seenKeyList = [];
	const spyCache = { getJudgment: (cacheAddress, getDone) => { seenKeyList.push(JSON.stringify(cacheAddress)); args.judgmentCache.getJudgment(cacheAddress, getDone); }, putJudgment: args.judgmentCache.putJudgment };
	judgeWith({ question: questionFor(YESTERDAY_POOL), judgeDouble: makeJudgeDouble(), judgmentCache: spyCache }, () => {
		harness.equal('the first getJudgment address is the pinned literal', seenKeyList[0], '{"promptHash":"b6d4a8c27a9c0e58cd1d9d9dbaa80e94e6606d981227ad17936ece16876f244f","model":"fakeProvider:judge-v1","rendererVersion":"evidenceRenderer-test-v1"}');
		next('', args);
	});
});

// SECTION 3 — the hub moved: the same text, today's card identities; no approval
taskList.push((args, next) => {
	harness.section('SECTION 3 — an unapproved stale hit is refused by name and asks nothing');
	const unapprovedDouble = makeJudgeDouble();
	judgeWith({ question: questionFor(TODAY_POOL), judgeDouble: unapprovedDouble, judgmentCache: args.judgmentCache }, (staleError) => {
		harness.match('the unapproved stale hit is refused, naming the remembered card', staleError, /remembers chosenStableId "hubV1:card\/birthDate" at ordinal 1, which is not the CURRENT rendered candidate/);
		harness.match('the refusal names the approval that would let it re-ask', staleError, /approveStaleHitReask/);
		harness.equal('the unapproved stale hit asks the judge zero times', unapprovedDouble.callCount, 0);
		next('', args);
	});
});

// SECTION 4 — approved: a stale hit is a miss; the old row stays readable and is marked superseded
taskList.push((args, next) => {
	harness.section('SECTION 4 — an approved stale hit re-asks once, stores beside the old row, and is counted as its own kind');
	const approvedDouble = makeJudgeDouble();
	judgeWith({ question: questionFor(TODAY_POOL), judgeDouble: approvedDouble, judgmentCache: args.judgmentCache, staleHitReaskApproved: true }, (approvedError, approvedJudged) => {
		harness.accepts('the approved stale hit is judged', approvedError ? [approvedError] : []);
		harness.equal('the approved stale hit asks the judge exactly once', approvedDouble.callCount, 1);
		harness.equal('it delivers today\'s card', approvedJudged && approvedJudged.chosenCardStableId, TODAY_POOL[0]);
		harness.ok('it is not a cache hit', approvedJudged && approvedJudged.cacheHit === false, JSON.stringify(approvedJudged && approvedJudged.cacheHit));
		harness.ok('it says staleHitReasked', approvedJudged && approvedJudged.staleHitReasked === true, JSON.stringify(approvedJudged && approvedJudged.staleHitReasked));
		harness.ok('its paid call reaches spendRecordList like any ask', approvedJudged && Array.isArray(approvedJudged.spendRecordList) && approvedJudged.spendRecordList.length === 1 && approvedJudged.spendRecordList[0].cacheHit === false && approvedJudged.spendRecordList[0].usd > 0, JSON.stringify(approvedJudged && approvedJudged.spendRecordList));
		storedRowJsonFor(args.judgmentCache, questionFor(TODAY_POOL), (rowError, rowJsonAfter) => {
			harness.equal('the old row reads back byte-identical (never overwritten)', rowJsonAfter, args.yesterdayRowJson);
			const supersededRowList = typeof args.judgmentCache.listSupersessions === 'function' ? null : [];
			if (supersededRowList !== null) {
				harness.ok('the cache can list supersessions', false, 'listSupersessions is absent');
				next('', args);
				return;
			}
			args.judgmentCache.listSupersessions({ promptHash: questionFor(TODAY_POOL).promptHash, model: 'fakeProvider:judge-v1', rendererVersion: RENDERER_VERSION }, (listError, supersessionList) => {
				harness.accepts('the supersessions list', listError ? [listError] : []);
				const onlySupersession = Array.isArray(supersessionList) && supersessionList.length === 1 ? supersessionList[0] : null;
				harness.ok('one supersession names the old row: what it superseded and by what', onlySupersession !== null && JSON.stringify(onlySupersession.supersededJudgment) === args.yesterdayRowJson && onlySupersession.judgment.chosenStableId === TODAY_POOL[0] && typeof onlySupersession.createdAt === 'string', JSON.stringify(supersessionList));
				const againDouble = makeJudgeDouble();
				judgeWith({ question: questionFor(TODAY_POOL), judgeDouble: againDouble, judgmentCache: args.judgmentCache }, (againError, againJudged) => {
					harness.accepts('the same question under today\'s pool is served again without approval', againError ? [againError] : []);
					harness.equal('served from the supersession: the judge is asked zero times', againDouble.callCount, 0);
					harness.ok('it is a cache hit, from the supersession', againJudged && againJudged.cacheHit === true && againJudged.servedFromSupersession === true, JSON.stringify({ cacheHit: againJudged && againJudged.cacheHit, servedFromSupersession: againJudged && againJudged.servedFromSupersession }));
					harness.equal('and delivers today\'s card', againJudged && againJudged.chosenCardStableId, TODAY_POOL[0]);
					next('', args);
				});
			});
		});
	});
});

// SECTION 5 — R08-B2: a put the cache reports alreadyPresent with the SAME answer in other words delivers the stored judgment;
// a different answer still halts (the bridge-level twin of the latter is test-bgReplay g_alreadyPresentDifferentAnswerRefused)
taskList.push((args, next) => {
	harness.section('SECTION 5 — R08-B2: the same answer in other words is not a different judgment');
	const otherWordsQuestion = { ...questionFor(YESTERDAY_POOL), userPrompt: `${USER_PROMPT}\n(another writer)`, promptHash: promptHashOf('R08-B2 other words') };
	const firstWriterJudgment = { choice: '1', category: 'strong', rationale: 'the first writer said Birth Date in its own words', chosenStableId: YESTERDAY_POOL[0], judgeSummary: null };
	let putSeen = false;
	const racingCache = {
		getJudgment: (cacheAddress, getDone) => (putSeen ? getDone('', { judgment: firstWriterJudgment, generation: null, createdAt: null, fillingSpendCallList: null }) : getDone('', { judgment: null })),
		putJudgment: (unusedPut, putDone) => {
			putSeen = true;
			putDone('', { stored: false, alreadyPresent: true });
		},
	};
	const recordCountBefore = matchForensics.recordList.length;
	judgeWith({ question: otherWordsQuestion, judgeDouble: makeJudgeDouble(), judgmentCache: racingCache }, (sameAnswerError, sameAnswerJudged) => {
		harness.accepts('the same answer with another rationale is delivered, not halted', sameAnswerError ? [sameAnswerError] : []);
		harness.equal('it delivers the STORED first writer\'s rationale (what a cached replay would freeze)', sameAnswerJudged && sameAnswerJudged.rationale, firstWriterJudgment.rationale);
		const lastRecord = matchForensics.recordList[matchForensics.recordList.length - 1];
		harness.ok('the forensic record keeps the rationale THIS ask\'s judge actually gave', matchForensics.recordList.length === recordCountBefore + 1 && lastRecord.rationale === 'Birth Date means the same thing as Student Birth Date', JSON.stringify(lastRecord && lastRecord.rationale));
		putSeen = false;
		const contradictingJudgment = { ...firstWriterJudgment, choice: '2', chosenStableId: YESTERDAY_POOL[1] };
		racingCache.getJudgment = (cacheAddress, getDone) => (putSeen ? getDone('', { judgment: contradictingJudgment, generation: null, createdAt: null, fillingSpendCallList: null }) : getDone('', { judgment: null }));
		judgeWith({ question: otherWordsQuestion, judgeDouble: makeJudgeDouble(), judgmentCache: racingCache }, (differentAnswerError) => {
			harness.match('a different answer still halts by name', differentAnswerError, /was already judged by another writer in this run and the answers differ/);
			next('', args);
		});
	});
});

// SECTION 6 — the declared input is refused when it is not a boolean
taskList.push((args, next) => {
	harness.section('SECTION 6 — staleHitReaskApproved is true, false or absent; anything else is refused by name');
	judgeWith({ question: questionFor(TODAY_POOL), judgeDouble: makeJudgeDouble(), judgmentCache: args.judgmentCache, staleHitReaskApproved: 'yes' }, (badApprovalError) => {
		harness.match('a non-boolean approval is refused', badApprovalError, /staleHitReaskApproved is "yes"/);
		next('', args);
	});
});

// SECTION 7 — the bridge, end to end, on a real judgment-cache file: the pre-pass counts, prices and refuses; an exact approval
// re-asks only the stale hits; the next run is served from the supersessions and freezes the same block
const scenarioLib = require('./testSupport/toyBridgeScenario');
const Database = require('better-sqlite3');
const scenarioCacheFilePath = path.join(scratchDirPath, 'scenarioJudgmentCache.sqlite3');
const runToyBridge = ({ judgmentCache, fakeClient, approvalCountByBridgeName }, runDone) => {
	const scenario = scenarioLib.makeScenario();
	scenario.stores.judgmentCache = judgmentCache;
	scenario.specInferenceConfigOverride = { llmClient: fakeClient, spendPricer: scenarioLib.FIXTURE_SPEND_PRICER, ...(approvalCountByBridgeName === undefined ? {} : { staleHitReaskApprovalCountByBridgeName: approvalCountByBridgeName }) };
	scenarioLib.runScenario(scenario, (unusedError, outcome) => runDone(outcome));
};
const entryRowsDigestOf = () => {
	const rawDb = new Database(scenarioCacheFilePath, { readonly: true });
	const entryRowList = rawDb.prepare('SELECT seq, promptHash, model, rendererVersion, judgmentJson, generation, createdAt FROM judgmentCacheEntries ORDER BY seq').all();
	const supersessionCount = rawDb.prepare('SELECT COUNT(*) AS supersessionCount FROM judgmentSupersessions').get().supersessionCount;
	rawDb.close();
	return { entryRowCount: entryRowList.length, entryRowsDigest: crypto.createHash('sha256').update(JSON.stringify(entryRowList)).digest('hex'), supersessionCount };
};
taskList.push((args, next) => {
	harness.section('SECTION 7 — the bridge: pre-pass refusal, exact approval, re-ask of the stale only, served from the supersession after');
	judgmentCacheModule.open({ databaseFilePath: scenarioCacheFilePath }, (openError, scenarioCache) => {
		if (openError) {
			next(openError);
			return;
		}
		const fillClient = scenarioLib.makeFakeRealClient({});
		runToyBridge({ judgmentCache: scenarioCache, fakeClient: fillClient }, (fillOutcome) => {
			harness.ok('the filling run judges and stores', !fillOutcome.runError && fillClient.callCount > 0, String(fillOutcome.runError || ''));
			// yesterday's card identities: every pick in the cache now names a card today's pool does not hold
			const rawDb = new Database(scenarioCacheFilePath);
			const pickRowList = rawDb.prepare('SELECT seq, judgmentJson FROM judgmentCacheEntries').all().filter((oneRow) => JSON.parse(oneRow.judgmentJson).chosenStableId !== null);
			pickRowList.forEach((oneRow) => rawDb.prepare('UPDATE judgmentCacheEntries SET judgmentJson = ? WHERE seq = ?').run(JSON.stringify({ ...JSON.parse(oneRow.judgmentJson), chosenStableId: `${JSON.parse(oneRow.judgmentJson).chosenStableId}@hubV1` }), oneRow.seq));
			rawDb.close();
			const staleCount = pickRowList.length;
			const rowsBefore = entryRowsDigestOf();
			const refusedClient = scenarioLib.makeFakeRealClient({});
			runToyBridge({ judgmentCache: scenarioCache, fakeClient: refusedClient }, (refusedOutcome) => {
				harness.match('unapproved: refused by name with the count, the price and the flag', refusedOutcome.runError, new RegExp(`bridge toyCrosswalkPlugin has ${staleCount} stale cache hit\\(s\\) .*re-asking them costs about \\$\\d+\\.\\d{4} for ${staleCount}, and 0 more are UNPRICED.*--approveStaleHitReask=toyCrosswalkPlugin:${staleCount}`));
				harness.equal('unapproved: nothing was asked', refusedClient.callCount, 0);
				const wrongCountClient = scenarioLib.makeFakeRealClient({});
				runToyBridge({ judgmentCache: scenarioCache, fakeClient: wrongCountClient, approvalCountByBridgeName: { toyCrosswalkPlugin: staleCount + 1 } }, (wrongCountOutcome) => {
					harness.match('an approval of a different count is refused by name', wrongCountOutcome.runError, new RegExp(`approves ${staleCount + 1} stale hit\\(s\\) for bridge toyCrosswalkPlugin, but it has ${staleCount} stale`));
					harness.equal('a wrong count asks nothing', wrongCountClient.callCount, 0);
					const approvedClient = scenarioLib.makeFakeRealClient({});
					runToyBridge({ judgmentCache: scenarioCache, fakeClient: approvedClient, approvalCountByBridgeName: { toyCrosswalkPlugin: staleCount } }, (approvedOutcome) => {
						const approvedSpend = approvedOutcome.runReport ? approvedOutcome.runReport.counts.judgeSpend : {};
						harness.accepts('an exact approval runs', approvedOutcome.runError ? [approvedOutcome.runError] : []);
						harness.equal('it asks exactly the stale hits', approvedClient.callCount, staleCount);
						harness.ok('the report counts them under staleHitReasked, never under asked or servedFromCache', approvedSpend.staleHitReasked === staleCount && approvedSpend.staleHitApprovedCount === staleCount && approvedSpend.asked === 0, JSON.stringify(approvedSpend));
						harness.ok('the re-asks reach the run\'s spend', approvedSpend.usd > 0 && approvedSpend.inputTokens === staleCount * 10, JSON.stringify(approvedSpend));
						const rowsAfter = entryRowsDigestOf();
						harness.ok('judgmentCacheEntries is untouched (row count and a digest of every row in order)', rowsAfter.entryRowCount === rowsBefore.entryRowCount && rowsAfter.entryRowsDigest === rowsBefore.entryRowsDigest, JSON.stringify({ rowsBefore, rowsAfter }));
						harness.equal('one supersession per re-asked stale hit', rowsAfter.supersessionCount, staleCount);
						const replayClient = scenarioLib.makeFakeRealClient({});
						runToyBridge({ judgmentCache: scenarioCache, fakeClient: replayClient }, (replayOutcome) => {
							const replaySpend = replayOutcome.runReport ? replayOutcome.runReport.counts.judgeSpend : {};
							harness.accepts('the next run needs no approval', replayOutcome.runError ? [replayOutcome.runError] : []);
							harness.equal('and asks nothing', replayClient.callCount, 0);
							harness.ok('it counts them under servedFromSupersession', replaySpend.servedFromSupersession === staleCount && replaySpend.staleHitReasked === undefined && replaySpend.staleHitApprovedCount === undefined && replaySpend.asked === 0, JSON.stringify(replaySpend));
							const approvedBlockId = approvedOutcome.runReport && approvedOutcome.runReport.decisionBlock ? approvedOutcome.runReport.decisionBlock.decisionBlockHash : null;
							const replayBlockId = replayOutcome.runReport && replayOutcome.runReport.decisionBlock ? replayOutcome.runReport.decisionBlock.decisionBlockHash : null;
							harness.ok('and freezes the same decision block as the run that re-asked', typeof approvedBlockId === 'string' && approvedBlockId === replayBlockId, `${approvedBlockId} vs ${replayBlockId}`);
							next('', args);
						});
					});
				});
			});
		});
	});
});

// SECTION 8 — the render split leaves the bridge's rendered prompts and cache addresses byte-identical: one toy prompt, its user
// prompt's sha256 and its cache address, pinned from c5fcbf47 (the whole list matched there: DEVLOG, promptPin)
taskList.push((args, next) => {
	harness.section('SECTION 8 — a toy bridge prompt and its cache address are byte-identical to c5fcbf47');
	const pinScenario = scenarioLib.makeScenario();
	pinScenario.judgeClientOverride = scenarioLib.makeFakeRealClient({});
	const innerGet = pinScenario.stores.judgmentCache.getJudgment;
	const seenAddressSet = new Set();
	pinScenario.stores.judgmentCache.getJudgment = (cacheAddress, getDone) => {
		seenAddressSet.add(JSON.stringify(cacheAddress));
		innerGet(cacheAddress, getDone);
	};
	scenarioLib.runScenario(pinScenario, (unusedError, pinOutcome) => {
		const firstRecord = pinOutcome.stores.matchForensics.recordList.length > 0 ? pinOutcome.stores.matchForensics.recordList[0].record : {};
		harness.equal('the first judged prompt\'s promptHash', firstRecord.promptHash, '83d3883c97b1d595e2a5c03fd815d59b33160dc04778b0f34087eeeef2ed978a');
		harness.equal('its user prompt, byte for byte (sha256)', crypto.createHash('sha256').update(String(firstRecord.userPrompt)).digest('hex'), '2145cff46ae9d6307e8c5d9cb2aae9ceff3d338858b84a31102a555f5941d448');
		harness.ok('its cache address is the pinned literal', seenAddressSet.has('{"promptHash":"83d3883c97b1d595e2a5c03fd815d59b33160dc04778b0f34087eeeef2ed978a","model":"anthropic:fake-anthropic-judge-v1","rendererVersion":"bridgeEvidenceRenderer-v1"}'), Array.from(seenAddressSet).join('\n'));
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	harness.accepts('the suite ran every section', pipeError ? [pipeError] : []);
	reportReached = true;
	harness.report();
});
