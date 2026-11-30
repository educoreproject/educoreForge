#!/usr/bin/env node
'use strict';

// test-goldEvalCheckStrict.js — gate for guardFixes Build 1a step 3 and 4 (deep review F-1, F-3, F-3e, R02-B5, T4 new 7):
// -goldEvalCheck reads the build's gate rows and its evidence STRICTLY.
//
// PROVES (pure, lib/gold-eval-gate-rows.js):
//   (a) gate rows: every required gate pass -> no refusal; a fail, a notRun census, a passWithAllowedLoss fidelity, a missing
//       gate, a duplicated gate and a manifest other than the one certified are each refused by name; a fidelity notRun is
//       accepted ONLY with the structured fidelityGateDeclared false (never from its prose)
//   (b) the required gate list is graph-contract channelA without goldEvalCheck itself (the registry cannot drift alone)
//   (c) stage summary: no standards list, inventedTotal null / '0' / -1 / 1.5, a declared row without statement counts and
//       one over 0 source statements are each refused by name; a well-formed summary is not
//   (d) the recipe: the same text as the build read -> ''; another text, no recorded hash, or no recipe located -> refused
//   (e) the round-trip stage summary carries the statement counts from the verdict's census
// PROVES (wiring, the REAL actions.js driven in process):
//   (f) a run directory without gateAttestationRows.json is refused as predating gate rows; rows with a fail are refused
//       under BUILD GATES; a summary without statement counts is refused; a wrong --recipePath is refused under RECIPE
//   (g) ⟪R02-B5⟫ the delta refusal reaches the store actually resolved: a CONFIGURED store (no flag) that is an unfolded
//       delta is refused by name
// RED TWINS (in memory): each refusal removed from its module or from actions.js, observed red.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: -goldEvalCheck reads the gate rows, the stage summary and the recipe strictly
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadBuildJsDouble } = require('../../../lib/bridge-framework/test/testSupport/bridgeTwinFactories');
const graphContract = require('../../../lib/vocabulary/graph-contract');
const contentAddress = require('../../../lib/content-address/content-address')();
const storeReference = require('../../../lib/store-reference/store-reference');
const standardsDatabaseModule = require('../../../lib/standards-database/standards-database');
const roundTripStageStatics = require('../lib/round-trip-stage');

const GATE_ROWS_PATH = path.join(__dirname, '..', 'lib', 'gold-eval-gate-rows.js');
const ACTIONS_PATH = path.join(__dirname, '..', 'lib', 'actions.js');
const STAGE_PATH = path.join(__dirname, '..', 'lib', 'round-trip-stage.js');
const TREE_ROOT = path.join(__dirname, '..', '..', '..');
const gateRowsFor = (mutationList) => (mutationList.length === 0 ? require(GATE_ROWS_PATH) : loadBuildJsDouble({ buildJsPath: GATE_ROWS_PATH, mutationList }));
const actionsFactoryFor = (mutationList) => (mutationList.length === 0 ? require(ACTIONS_PATH) : loadBuildJsDouble({ buildJsPath: ACTIONS_PATH, mutationList }));
const stageFor = (mutationList) => (mutationList.length === 0 ? require(STAGE_PATH) : loadBuildJsDouble({ buildJsPath: STAGE_PATH, mutationList }))();
const silentXLog = { status: () => {}, result: () => {}, error: () => {}, verbose: () => {} };
const scratchDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'goldEvalCheckStrict-'));

// ---------------------------------------------------------------- fixtures
const passingRowFor = (gateName) => ({ gate: gateName, verdict: 'pass', detail: 'fixture' });
const REQUIRED_GATE_LIST = ['fidelity', 'roundTrip', 'embeddingCoverage', 'forgeCensus'];
const gateRowsDocumentWith = (rowByGate, extra) => ({ manifestRefId: 'manifest-fixture', recipeHash: 'h', ...(extra || {}), gateRowList: REQUIRED_GATE_LIST.map((gateName) => ({ ...passingRowFor(gateName), ...(rowByGate[gateName] || {}) })) });
const COUNTS = { sourceStatementCount: 7, graphStatementCount: 7, matchedStatementCount: 7 };
const declaredRowWith = (extra) => ({ token: 'toy', disposition: 'declared', ran: true, roundTripClean: true, inventedTotal: 0, lostTotal: 0, ...COUNTS, ...(extra || {}) });

// a real recipe of this tree, so the verb locates it from the run directory's name exactly as it does for a real build
const FIXTURE_RECIPE_NAME = 'fourWithHub';
const FIXTURE_RECIPE_PATH = path.join(TREE_ROOT, 'recipes', `${FIXTURE_RECIPE_NAME}.recipe.jsonc`);
const fixtureRecipeHash = contentAddress.blockIdForText(require('../lib/recipe')().loadRecipe(FIXTURE_RECIPE_PATH, { forgesDirPath: path.join(TREE_ROOT, 'forges') }).recipeText);
const OTHER_RECIPE_PATH = path.join(TREE_ROOT, 'recipes', 'edfiOnly.recipe.jsonc');
let runDirCount = 0;
// a run directory as a real build leaves it: the stage summary, one verdict artifact, and (unless omitted) the gate rows
const runDirWith = ({ summaryRowList, gateRowsDocument }) => {
	runDirCount += 1;
	const runDirPath = path.join(scratchDirPath, `run${runDirCount}`, `${FIXTURE_RECIPE_NAME}_20261130-12000${runDirCount % 10}`);
	const verdictDirPath = path.join(runDirPath, roundTripStageStatics.STAGE_SUBDIR_NAME, 'toy');
	fs.mkdirSync(verdictDirPath, { recursive: true });
	const verdictPath = path.join(verdictDirPath, roundTripStageStatics.VERDICT_FILE_NAME);
	fs.writeFileSync(verdictPath, JSON.stringify({ roundTripClean: true, graph: { boltUrl: 'bolt://localhost:9999' } }));
	const standards = summaryRowList === null ? undefined : summaryRowList.map((oneRow) => ({ ...oneRow, verdictPath }));
	fs.writeFileSync(path.join(runDirPath, roundTripStageStatics.STAGE_SUBDIR_NAME, roundTripStageStatics.STAGE_SUMMARY_FILE_NAME), JSON.stringify({ stageRan: true, disposition: 'ran', containerName: 'DEV_fixture', declaredTokens: ['toy'], absentTokens: [], standards }));
	if (gateRowsDocument !== null) {
		fs.writeFileSync(path.join(runDirPath, 'gateAttestationRows.json'), JSON.stringify(gateRowsDocument));
	}
	return runDirPath;
};
// the REAL actions.js in process (the idiom of test-goldEvalBridgeSibling): process.global replaced for one call
const driveGoldEvalCheck = ({ mutationList, values, storesConfig }, callback) => {
	const originalGlobal = process.global;
	const replacement = { xLog: silentXLog, getConfig: (sectionName) => (sectionName === 'stores' ? storesConfig || {} : {}), commandLineParameters: { switches: {}, values, fileList: [] }, rawConfig: {} };
	delete process.global;
	process.global = replacement;
	actionsFactoryFor(mutationList)().goldEvalCheck((verdictError) => {
		delete process.global;
		process.global = originalGlobal;
		callback(String(verdictError || ''));
	});
};
const deltaFilePath = path.join(scratchDirPath, 'delta.sqlite3');
const referenceFilePath = path.join(scratchDirPath, 'record.sqlite3');

// ---------------------------------------------------------------- conjuncts
const conjunctJudgeByRefId = {
	a_gateRowsReadStrictly: (mutationList, done) => {
		const gateRows = gateRowsFor(mutationList);
		const refusalsFor = (gateRowsDocument) => gateRows.gateRowsRefusalListFor({ gateRowsDocument, manifestRefId: 'manifest-fixture' });
		const caseList = [
			['all pass', refusalsFor(gateRowsDocumentWith({})), /^$/],
			['census fail', refusalsFor(gateRowsDocumentWith({ forgeCensus: { verdict: 'fail', detail: 'FAILED — planted' } })), /gate 'forgeCensus' reads "fail", not pass — FAILED — planted/],
			['census notRun', refusalsFor(gateRowsDocumentWith({ forgeCensus: { verdict: 'notRun', detail: 'no standard was forged' } })), /gate 'forgeCensus' reads "notRun"/],
			['fidelity allowed loss', refusalsFor(gateRowsDocumentWith({ fidelity: { verdict: 'passWithAllowedLoss' } })), /gate 'fidelity' reads "passWithAllowedLoss"/],
			['fidelity skipped (structured)', refusalsFor(gateRowsDocumentWith({ fidelity: { verdict: 'notRun', fidelityGateDeclared: false, detail: 'skipped' } })), /^$/],
			['fidelity notRun (prose only)', refusalsFor(gateRowsDocumentWith({ fidelity: { verdict: 'notRun', detail: 'skipped: no standard in this build declares a fidelity gate' } })), /gate 'fidelity' reads "notRun"/],
			['missing gate', refusalsFor({ ...gateRowsDocumentWith({}), gateRowList: gateRowsDocumentWith({}).gateRowList.slice(1) }), /gate 'fidelity': 0 row\(s\)/],
			['duplicated gate', refusalsFor({ ...gateRowsDocumentWith({}), gateRowList: gateRowsDocumentWith({}).gateRowList.concat([passingRowFor('roundTrip')]) }), /gate 'roundTrip': 2 row\(s\)/],
			['another manifest', refusalsFor(gateRowsDocumentWith({}, { manifestRefId: 'some-other-manifest' })), /written for manifest "some-other-manifest", not the manifest being certified \(manifest-fixture\)/],
			['no row list', refusalsFor({ manifestRefId: 'manifest-fixture' }), /carry no gateRowList/],
		];
		const wrongList = caseList.filter(([, refusalList, expectedPattern]) => !expectedPattern.test(refusalList.join(' | ')));
		done({ pass: wrongList.length === 0, detail: wrongList.length ? wrongList.map(([caseName, refusalList]) => `${caseName}: ${JSON.stringify(refusalList)}`).join(' || ') : `${caseList.length} cases as expected` });
	},
	b_requiredListIsChannelA: (mutationList, done) => {
		const expectedList = graphContract.ATTESTATION_GATE_LIST_BY_CHANNEL.channelA.filter((gateName) => gateName !== 'goldEvalCheck');
		const requiredList = gateRowsFor(mutationList).GATE_ROW_RULES.requiredGateList;
		done({ pass: JSON.stringify(requiredList.slice().sort()) === JSON.stringify(expectedList.slice().sort()), detail: `required ${JSON.stringify(requiredList)}; channelA without goldEvalCheck ${JSON.stringify(expectedList)}` });
	},
	c_stageSummaryReadStrictly: (mutationList, done) => {
		const refusalsFor = (summary) => gateRowsFor(mutationList).stageSummaryRefusalListFor({ summary }).join(' | ');
		const caseList = [
			['well formed', refusalsFor({ standards: [declaredRowWith()] }), /^$/],
			['no standards list', refusalsFor({}), /carries no standards list/],
			['inventedTotal null', refusalsFor({ standards: [declaredRowWith({ inventedTotal: null })] }), /'toy' reports inventedTotal=null — it must be a non-negative integer/],
			["inventedTotal '0'", refusalsFor({ standards: [declaredRowWith({ inventedTotal: '0' })] }), /inventedTotal="0"/],
			['inventedTotal -1', refusalsFor({ standards: [declaredRowWith({ inventedTotal: -1 })] }), /inventedTotal=-1/],
			['inventedTotal 1.5', refusalsFor({ standards: [declaredRowWith({ inventedTotal: 1.5 })] }), /inventedTotal=1.5/],
			['no statement counts', refusalsFor({ standards: [declaredRowWith({ sourceStatementCount: undefined, graphStatementCount: undefined, matchedStatementCount: undefined })] }), /'toy' carries no statement count \(sourceStatementCount, graphStatementCount, matchedStatementCount\)/],
			['zero source statements', refusalsFor({ standards: [declaredRowWith({ sourceStatementCount: 0, graphStatementCount: 0, matchedStatementCount: 0 })] }), /'toy' compared 0 source statements/],
			['an undeclared row is not read', refusalsFor({ standards: [{ token: 'absentOne', disposition: 'absent', ran: false }] }), /^$/],
		];
		const wrongList = caseList.filter(([, refusalText, expectedPattern]) => !expectedPattern.test(refusalText));
		done({ pass: wrongList.length === 0, detail: wrongList.length ? wrongList.map(([caseName, refusalText]) => `${caseName}: ${refusalText || '(none)'}`).join(' || ') : `${caseList.length} cases as expected` });
	},
	d_recipeComparedWithTheBuildsOwn: (mutationList, done) => {
		const gateRows = gateRowsFor(mutationList);
		const recipeText = 'the recipe text this build read';
		const recordedHash = contentAddress.blockIdForText(recipeText);
		const sameText = gateRows.recipeHashRefusalFor({ recipeText, recipePath: 'r.jsonc', gateRowsDocument: { recipeHash: recordedHash } });
		const otherText = gateRows.recipeHashRefusalFor({ recipeText: `${recipeText} (edited)`, recipePath: 'r.jsonc', gateRowsDocument: { recipeHash: recordedHash } });
		const noHash = gateRows.recipeHashRefusalFor({ recipeText, recipePath: 'r.jsonc', gateRowsDocument: { recipeHash: '' } });
		const noRecipe = gateRows.recipeHashRefusalFor({ recipeText: undefined, recipePath: null, gateRowsDocument: { recipeHash: recordedHash } });
		const pass = sameText === '' && /is not the recipe this build read/.test(otherText) && /record no recipe hash/.test(noHash) && /could not be located/.test(noRecipe);
		done({ pass, detail: `same: '${sameText}' | other: ${otherText} | no hash: ${noHash} | no recipe: ${noRecipe}` });
	},
	e_stageSummaryCarriesCounts: (mutationList, done) => {
		const outputDirPath = fs.mkdtempSync(path.join(scratchDirPath, 'stage-'));
		const verdict = {
			roundTripClean: true, inventedTotal: 0, lostTotal: 0, contentGapTotal: 0, explicitlyOmittedTotal: 0, lostList: [], explicitlyOmittedList: [], inventedList: [],
			explicitOmissionDeclaration: { rule: 'toy/rule.js', kindPropertyName: 'omittedKind', kindList: [], textBearingKindList: [], textPropertyName: '', caveatText: '' },
			semanticValidationLimit: 'a toy limit',
			census: { wallClockMs: 1, peakMemoryBytes: 1, statementCensus: { sourceStatementCount: 240, graphStatementCount: 238, matchedCount: 238 } },
		};
		stageFor(mutationList).runRoundTripStage(
			{
				stageSpec: { mode: 'build', enabled: true, outputDirPath, roster: { rosterRows: [{ token: 'alpha', standardName: 'ALPHA', disposition: 'declared', validatorPath: '/fake/roundTripValidator.js', validatorApi: { validate: (spec, cb) => cb('', verdict) }, snapshotDirPath: '/fake/snap' }], declaredTokens: ['alpha'], absentTokens: [], unresolvableTokens: [] } },
				containerHandle: { containerName: 'DEV_strict', boltUrl: 'bolt://localhost:9999', user: 'neo4j', password: 'x' },
				xLog: silentXLog,
			},
			(stageError, stageReport) => {
				const summaryRow = stageError ? null : JSON.parse(fs.readFileSync(stageReport.summaryFilePath, 'utf8')).standards[0];
				const pass = !!summaryRow && summaryRow.sourceStatementCount === 240 && summaryRow.graphStatementCount === 238 && summaryRow.matchedStatementCount === 238;
				done({ pass, detail: stageError || `summary row counts ${JSON.stringify({ source: summaryRow.sourceStatementCount, graph: summaryRow.graphStatementCount, matched: summaryRow.matchedStatementCount })}` });
			},
		);
	},
	f_verbRefusesOnEvidence: (mutationList, done) => {
		const passingRows = gateRowsDocumentWith({}, { recipeHash: fixtureRecipeHash });
		const valuesFor = (runDirPath, extraValues) => ({ buildLogDirPath: [runDirPath], manifestRefId: ['manifest-fixture'], standardsDatabaseFilePath: [path.join(scratchDirPath, 'noSuchStore.sqlite3')], ...(extraValues || {}) });
		driveGoldEvalCheck({ mutationList, values: valuesFor(runDirWith({ summaryRowList: [declaredRowWith()], gateRowsDocument: null })) }, (noRowsError) =>
			driveGoldEvalCheck({ mutationList, values: valuesFor(runDirWith({ summaryRowList: [declaredRowWith()], gateRowsDocument: gateRowsDocumentWith({ embeddingCoverage: { verdict: 'fail', detail: 'searchTextWithoutVector 3' } }, { recipeHash: fixtureRecipeHash }) })) }, (failRowError) =>
				driveGoldEvalCheck({ mutationList, values: valuesFor(runDirWith({ summaryRowList: [declaredRowWith({ sourceStatementCount: undefined })], gateRowsDocument: passingRows })) }, (noCountError) =>
					driveGoldEvalCheck({ mutationList, values: valuesFor(runDirWith({ summaryRowList: [declaredRowWith()], gateRowsDocument: passingRows }), { recipePath: [OTHER_RECIPE_PATH] }) }, (wrongRecipeError) => {
						const pass =
							/REFUSED — no gateAttestationRows\.json in .* predates gate rows/.test(noRowsError) &&
							/REFUSED — BUILD GATES[\s\S]*gate 'embeddingCoverage' reads "fail", not pass — searchTextWithoutVector 3/.test(failRowError) &&
							/'toy' carries no statement count/.test(noCountError) &&
							/REFUSED — RECIPE — the recipe .*edfiOnly\.recipe\.jsonc .* is not the recipe this build read/.test(wrongRecipeError);
						done({ pass, detail: `no rows: ${noRowsError.slice(0, 120)} | fail row: ${failRowError.slice(0, 160)} | no counts: ${noCountError.slice(0, 120)} | wrong recipe: ${wrongRecipeError.slice(0, 200)}` });
					}),
				),
			),
		);
	},
	g_resolvedStoreDeltaRefused: (mutationList, done) => {
		const runDirPath = runDirWith({ summaryRowList: [declaredRowWith()], gateRowsDocument: gateRowsDocumentWith({}, { recipeHash: fixtureRecipeHash }) });
		driveGoldEvalCheck({ mutationList, values: { buildLogDirPath: [runDirPath], manifestRefId: ['manifest-fixture'] }, storesConfig: { graphBuilderSupportFilePath: deltaFilePath } }, (configuredDeltaError) => {
			const pass = /REFUSED — '.*delta\.sqlite3' is an UNFOLDED DELTA of '.*record\.sqlite3'/.test(configuredDeltaError);
			done({ pass, detail: configuredDeltaError.slice(0, 240) || 'certified from the configured delta' });
		});
	},
};

const TWIN_LIST = [
	{ conjunctRefId: 'a_gateRowsReadStrictly', twinName: 'failRowAccepted', target: 'gateRows', find: "		if (gateRow.verdict === vocabulary.BUILD_ATTESTATION_VERDICT.PASS) {", replace: "		if (gateRow.verdict !== 'notRun' || gateRow.verdict === vocabulary.BUILD_ATTESTATION_VERDICT.PASS) {" },
	{ conjunctRefId: 'a_gateRowsReadStrictly', twinName: 'fidelityNotRunFromProse', target: 'gateRows', find: '		if (gateRow.verdict === vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN && notRunRule && gateRow[notRunRule.fieldName] === notRunRule.fieldValue) {', replace: '		if (gateRow.verdict === vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN && notRunRule) {' },
	{ conjunctRefId: 'a_gateRowsReadStrictly', twinName: 'manifestNotCompared', target: 'gateRows', find: "	if (typeof manifestRefId === 'string' && gateRowsDocument.manifestRefId !== manifestRefId) {", replace: '	if (false) {' },
	{ conjunctRefId: 'c_stageSummaryReadStrictly', twinName: 'looseInventedTotal', target: 'gateRows', find: '			if (!isNonNegativeInteger(oneRow.inventedTotal)) {', replace: '			if (oneRow.inventedTotal > 0) {' },
	{ conjunctRefId: 'c_stageSummaryReadStrictly', twinName: 'zeroStatementsAccepted', target: 'gateRows', find: '			if (oneRow.sourceStatementCount === 0) {', replace: '			if (false) {' },
	{ conjunctRefId: 'd_recipeComparedWithTheBuildsOwn', twinName: 'hashNotCompared', target: 'gateRows', find: '	if (recipeHash !== gateRowsDocument.recipeHash) {', replace: '	if (false) {' },
	{ conjunctRefId: 'e_stageSummaryCarriesCounts', twinName: 'countsNotCarried', target: 'stage', find: '					sourceStatementCount: statementCensusOf(verdict).sourceStatementCount,', replace: '' },
	{ conjunctRefId: 'f_verbRefusesOnEvidence', twinName: 'gateRowsUnread', target: 'actions', find: '	if (gateRowsRefusalList.length) {', replace: '	if (false) {' },
	{ conjunctRefId: 'f_verbRefusesOnEvidence', twinName: 'recipeUnchecked', target: 'actions', find: '	if (recipeHashRefusal) {', replace: '	if (false) {' },
	{ conjunctRefId: 'g_resolvedStoreDeltaRefused', twinName: 'flagOnlyDeltaCheck', target: 'actions', find: '	if (resolvedStoreDeltaRefusal) {', replace: '	if (false) {' },
];

const refIdList = Object.keys(conjunctJudgeByRefId);
let reportedCount = 0; // every judge's callback counts here, so a dropped one fails the totals check
const runSequence = (stepList, whenDone) => {
	const nextStep = (stepIndex) => (stepIndex >= stepList.length ? whenDone() : stepList[stepIndex](() => nextStep(stepIndex + 1)));
	nextStep(0);
};
// each conjunct compiles ONE module (gold-eval-gate-rows, round-trip-stage or actions; the twin's target names it), so the
// twin's mutation goes to that module and every other module stays real
const judgeUnderTwin = (oneTwin, callback) => conjunctJudgeByRefId[oneTwin.conjunctRefId]([{ find: oneTwin.find, replace: oneTwin.replace }], callback);

standardsDatabaseModule().open({ databaseFilePath: referenceFilePath }, (referenceError) => {
	storeReference.stampReference({ familyName: 'standardsDatabase', databaseFilePath: deltaFilePath, referenceDatabaseFilePath: referenceFilePath }, (stampError) => {
		setImmediate(() => {
			harness.ok('the fixture stores were made (a store of record and a delta over it)', !referenceError && !stampError, `${referenceError} ${stampError}`);
			harness.section('BASELINE — the real modules pass every conjunct');
			runSequence(
				refIdList.map((oneRefId) => (stepDone) => conjunctJudgeByRefId[oneRefId]([], (verdict) => { reportedCount += 1; harness.ok(`${oneRefId} PASS`, verdict.pass, verdict.detail); stepDone(); })),
				() => {
					harness.section('THE TWIN SWEEP — each twin OBSERVED RED (its module compiled in memory with the check removed)');
					runSequence(
						TWIN_LIST.map((oneTwin) => (stepDone) =>
							judgeUnderTwin(oneTwin, (verdict) => {
								reportedCount += 1;
								harness.ok(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !verdict.pass, verdict.detail);
								harness.note(`RED-OBSERVED ${oneTwin.conjunctRefId} twin='${oneTwin.twinName}' → ${verdict.pass ? 'STILL PASSING' : 'FAIL'}: ${verdict.detail}`);
								stepDone();
							})),
						() => {
							harness.equal('every conjunct and every twin reported (a dropped callback fails here)', reportedCount, refIdList.length + TWIN_LIST.length);
							fs.rmSync(scratchDirPath, { recursive: true, force: true });
							harness.report();
						},
					);
				},
			);
		});
	});
});
