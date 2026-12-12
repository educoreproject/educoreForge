#!/usr/bin/env node
'use strict';

// test-gateBinding.js — gate for F-1 and F-22 (deep review 2026-11-21; guardFixes Build 1a): a build gate row that says fail
// STOPS the build. Before this, materialize recorded the row and called back success, so a build whose census, embedding
// coverage or round trip failed exited 0. Hermetic: build.js's real materialize tail over doubles.
//
// PROVES:
//   (a) a forgeCensus row that says fail refuses by name (the gate, its detail, the manifest id), AFTER finish was handed
//       every row (the certificate records the failure), and the eval golden is NOT retained
//   (b) an embeddingCoverage fail and a roundTrip fail refuse likewise
//   (c) rows of pass, notRun and passWithAllowedLoss do not refuse: the graph is retained and the result rides out
//   (d) a run with a directory writes gateAttestationRows.json beside finishReport.json — the manifest id and the four rows
//       finish was handed — on a refusal too (the evidence of the failure); a -replay (no run directory) writes nothing and
//       still refuses on a fail row
//   (e) the fidelity runner's skip row carries the structured fidelityGateDeclared false (what -goldEvalCheck reads)
// RED TWINS (in memory, build.js double): refusalRemoved -> (a)(b); refusalBeforeFinish -> (a); rowsFileNotWritten -> (d);
// refusalCountsNotRunAsFail -> (c); skipFieldDropped -> (e).

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: a build gate row that says fail stops the build (F-1, F-22)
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

const BUILD_JS_PATH = path.join(__dirname, '..', 'lib', 'build.js');
const buildLibFor = (mutationList) => (mutationList.length === 0 ? require(BUILD_JS_PATH) : loadBuildJsDouble({ buildJsPath: BUILD_JS_PATH, mutationList }));
const silentXLog = { status: () => {}, result: () => {}, error: () => {}, verbose: () => {} };
const scratchDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'gateBinding-'));

const PASSING_ROW_BY_GATE = {
	fidelity: { gate: 'fidelity', verdict: 'passWithAllowedLoss', detail: 'double: 3 lost under an allowance of 3', inventedTotal: 0 },
	embeddingCoverage: { gate: 'embeddingCoverage', verdict: 'pass', detail: 'double: every count 0', missingVectorTotal: 0 },
	forgeCensus: { gate: 'forgeCensus', verdict: 'notRun', detail: 'double: no standard was forged' },
};
const CLEAN_STAGE_REPORT = { stageRan: true, summaryFilePath: '/double/roundTrip/roundTripStageSummary.json', standards: [{ token: 'toy', ran: true, roundTripClean: true, lostTotal: 0, inventedTotal: 0, explicitlyOmittedTotal: 0, explicitOmissionDeclarationText: 'double: nothing omitted' }] };
const FAILING_STAGE_REPORT = { ...CLEAN_STAGE_REPORT, standards: [{ ...CLEAN_STAGE_REPORT.standards[0], roundTripClean: false, lostTotal: 4 }] };

// the materialize tail over doubles; rowByGate overrides the passing rows; runDirPath null is a -replay
const runMaterialize = ({ buildLib, rowByGate, stageReport, runDirPath }, done) => {
	const finishCallList = [];
	const retainCallList = [];
	const replayDouble = {
		create: (spec, callback) => callback('', { graphName: 'DEV_gateBindingDouble', boltUrl: 'bolt://double:1' }),
		init: (spec, callback) => callback('', { legacyStringIntegerTotal: 0, legacyStringIntegerCountBySource: {} }),
		retain: (graphHandle, callback) => {
			retainCallList.push(graphHandle.graphName);
			callback('');
		},
		delete: (graphHandle, callback) => callback(''),
		finish: (spec, callback) => {
			finishCallList.push(spec);
			callback('', { passportElementId: 'double:passport', writeCount: 1, xorVerified: true, applied: [] });
		},
	};
	const rowFor = (gateName) => ({ ...PASSING_ROW_BY_GATE[gateName], ...(rowByGate[gateName] || {}) });
	buildLib.materializeSchemaBlocks(
		{
			xLog: silentXLog,
			replay: replayDouble,
			resolvedSchemaBlocks: [],
			manifestId: 'manifest-double-0001',
			memberCount: 0,
			standardTokens: ['toy'],
			commandLineParameters: { switches: {}, values: {} },
			fidelityGateRunner: (runnerArguments, callback) => callback('', rowFor('fidelity')),
			storeResolver: () => {},
			storeReader: { getManifest: () => {} },
			roundTripStageRunner: (spec, callback) => callback('', stageReport),
			roundTripStageSpec: { mode: 'double' },
			frameworkFingerprintList: [],
			embeddingCoverageGateRunner: (spec, callback) => callback('', rowFor('embeddingCoverage')),
			finishReportFilePath: runDirPath === null ? null : path.join(runDirPath, 'finishReport.json'),
			forgeCensusGateRunner: (spec, callback) => callback('', rowFor('forgeCensus')),
			forgeCensusSpec: runDirPath === null ? null : { expectationList: [] },
			ontologyShapesGateRunner: (spec, callback) => callback('', []), ontologyShapesSpec: { memberList: [] }, // educoreOntologyForge P6: no ontology shapes in a double
			buildRecipeHash: runDirPath === null ? undefined : 'recipe-hash-double',
		},
		(materializeError, materializeResult) => {
			const rowsFilePath = runDirPath === null ? null : path.join(runDirPath, 'gateAttestationRows.json');
			done({
				materializeError,
				materializeResult,
				finishGateList: finishCallList.length ? finishCallList[0].gateResults.map((oneRow) => `${oneRow.gate}:${oneRow.verdict}`) : null,
				retainCallList,
				rowsDocument: rowsFilePath && fs.existsSync(rowsFilePath) ? JSON.parse(fs.readFileSync(rowsFilePath, 'utf8')) : null,
			});
		},
	);
};
let runDirCount = 0;
const freshRunDirPath = () => {
	runDirCount += 1;
	const runDirPath = path.join(scratchDirPath, `run${runDirCount}`);
	fs.mkdirSync(runDirPath, { recursive: true });
	return runDirPath;
};

const conjunctJudgeByRefId = {
	a_censusFailRefusesAfterFinish: (mutationList, done) => {
		runMaterialize({ buildLib: buildLibFor(mutationList), rowByGate: { forgeCensus: { verdict: 'fail', detail: 'FAILED — TOY: role DmeOptionValue: forged 100, graph 99' } }, stageReport: CLEAN_STAGE_REPORT, runDirPath: freshRunDirPath() }, (outcome) => {
			const pass =
				/materialize REFUSED: 1 build gate\(s\) recorded fail[\s\S]*forgeCensus: FAILED — TOY: role DmeOptionValue: forged 100, graph 99[\s\S]*Manifest manifest-double-0001[\s\S]*NOT certified/.test(String(outcome.materializeError)) &&
				JSON.stringify(outcome.finishGateList) === JSON.stringify(['fidelity:passWithAllowedLoss', 'roundTrip:pass', 'embeddingCoverage:pass', 'forgeCensus:fail']) &&
				outcome.retainCallList.length === 0;
			done({ pass, detail: `${outcome.materializeError || 'materialized'}; finish handed ${JSON.stringify(outcome.finishGateList)}; retained ${JSON.stringify(outcome.retainCallList)}` });
		});
	},
	b_coverageAndRoundTripFailRefuse: (mutationList, done) => {
		const buildLib = buildLibFor(mutationList);
		runMaterialize({ buildLib, rowByGate: { embeddingCoverage: { verdict: 'fail', detail: 'searchTextWithoutVector 12' } }, stageReport: CLEAN_STAGE_REPORT, runDirPath: freshRunDirPath() }, (coverageOutcome) =>
			runMaterialize({ buildLib, rowByGate: {}, stageReport: FAILING_STAGE_REPORT, runDirPath: freshRunDirPath() }, (roundTripOutcome) => {
				const pass =
					/materialize REFUSED[\s\S]*embeddingCoverage: searchTextWithoutVector 12/.test(String(coverageOutcome.materializeError)) &&
					/materialize REFUSED[\s\S]*roundTrip: [\s\S]*FAILED: toy/.test(String(roundTripOutcome.materializeError));
				done({ pass, detail: `coverage: ${coverageOutcome.materializeError || 'materialized'} | roundTrip: ${roundTripOutcome.materializeError || 'materialized'}` });
			}),
		);
	},
	c_nonFailRowsDoNotRefuse: (mutationList, done) => {
		runMaterialize({ buildLib: buildLibFor(mutationList), rowByGate: {}, stageReport: CLEAN_STAGE_REPORT, runDirPath: freshRunDirPath() }, (outcome) => {
			const pass = !outcome.materializeError && !!outcome.materializeResult && outcome.materializeResult.manifestId === 'manifest-double-0001' && JSON.stringify(outcome.retainCallList) === JSON.stringify(['DEV_gateBindingDouble']);
			done({ pass, detail: `${outcome.materializeError || 'materialized'}; retained ${JSON.stringify(outcome.retainCallList)}` });
		});
	},
	d_rowsFileWrittenReplayWritesNone: (mutationList, done) => {
		const buildLib = buildLibFor(mutationList);
		runMaterialize({ buildLib, rowByGate: { forgeCensus: { verdict: 'fail', detail: 'FAILED — planted' } }, stageReport: CLEAN_STAGE_REPORT, runDirPath: freshRunDirPath() }, (buildOutcome) =>
			runMaterialize({ buildLib, rowByGate: { embeddingCoverage: { verdict: 'fail', detail: 'planted on replay' } }, stageReport: { stageRan: false, disposition: 'replayNotApplicable' }, runDirPath: null }, (replayOutcome) => {
				const rowsDocument = buildOutcome.rowsDocument;
				const pass =
					!!rowsDocument &&
					rowsDocument.manifestRefId === 'manifest-double-0001' &&
					rowsDocument.recipeHash === 'recipe-hash-double' &&
					JSON.stringify(rowsDocument.gateRowList.map((oneRow) => `${oneRow.gate}:${oneRow.verdict}`)) === JSON.stringify(buildOutcome.finishGateList) &&
					/FAILED — planted/.test(rowsDocument.gateRowList[3].detail) &&
					replayOutcome.rowsDocument === null &&
					/materialize REFUSED[\s\S]*embeddingCoverage: planted on replay/.test(String(replayOutcome.materializeError));
				done({ pass, detail: `rows file ${rowsDocument ? JSON.stringify(rowsDocument.gateRowList.map((oneRow) => oneRow.verdict)) : 'ABSENT'}; replay: ${replayOutcome.materializeError || 'materialized'}` });
			}),
		);
	},
	e_fidelitySkipIsStructured: (mutationList, done) => {
		buildLibFor(mutationList).runDeclaredFidelityGate({ xLog: silentXLog, graphName: 'G', standardTokens: ['edfi'], commandLineParameters: {} }, (gateError, row) => {
			done({ pass: !gateError && !!row && row.verdict === 'notRun' && row.fidelityGateDeclared === false, detail: gateError || JSON.stringify(row) });
		});
	},
};

const TWIN_LIST = [
	{ conjunctRefId: 'a_censusFailRefusesAfterFinish', twinName: 'refusalRemoved', find: '									if (failedGateRefusal) {', replace: '									if (false) {' },
	{ conjunctRefId: 'b_coverageAndRoundTripFailRefuse', twinName: 'refusalRemoved', find: '									if (failedGateRefusal) {', replace: '									if (false) {' },
	// a refusal before finish: the certificate would never record the failed row
	{ conjunctRefId: 'a_censusFailRefusesAfterFinish', twinName: 'refusalBeforeFinish', find: '							const gateResultList = [fidelityAttestation, roundTripRow, embeddingCoverageRow, forgeCensusRow];', replace: "							const gateResultList = [fidelityAttestation, roundTripRow, embeddingCoverageRow, forgeCensusRow];\n							if (failedGateRefusalFor({ gateResultList, manifestId, graphName: goldEval.graphName })) { callback(failedGateRefusalFor({ gateResultList, manifestId, graphName: goldEval.graphName })); return; }" },
	{ conjunctRefId: 'c_nonFailRowsDoNotRefuse', twinName: 'refusalCountsNotRunAsFail', find: '	const failedRowList = gateResultList.filter((oneRow) => !!oneRow && oneRow.verdict === vocabulary.BUILD_ATTESTATION_VERDICT.FAIL);', replace: '	const failedRowList = gateResultList.filter((oneRow) => !!oneRow && oneRow.verdict !== vocabulary.BUILD_ATTESTATION_VERDICT.PASS);' },
	{ conjunctRefId: 'd_rowsFileWrittenReplayWritesNone', twinName: 'rowsFileNotWritten', find: "										fs.writeFileSync(gateAttestationRowsFilePath, `${JSON.stringify(gateAttestationRowsDocumentFor({ gateResultList, manifestId, buildRecipeHash }), null, '\\t')}\\n`);", replace: '' },
	{ conjunctRefId: 'e_fidelitySkipIsStructured', twinName: 'skipFieldDropped', find: '			fidelityGateDeclared: false,', replace: '' },
];

const refIdList = Object.keys(conjunctJudgeByRefId);
let reportedCount = 0; // every judge's callback counts here, so a dropped one fails the totals check
const runSequence = (stepList, whenDone) => {
	const nextStep = (stepIndex) => (stepIndex >= stepList.length ? whenDone() : stepList[stepIndex](() => nextStep(stepIndex + 1)));
	nextStep(0);
};
harness.section('BASELINE — the real materialize tail passes every conjunct');
runSequence(
	refIdList.map((oneRefId) => (stepDone) => conjunctJudgeByRefId[oneRefId]([], (verdict) => { reportedCount += 1; harness.ok(`${oneRefId} PASS`, verdict.pass, verdict.detail); stepDone(); })),
	() => {
		harness.section('THE TWIN SWEEP — each twin OBSERVED RED under a build.js double (in memory)');
		runSequence(
			TWIN_LIST.map((oneTwin) => (stepDone) =>
				conjunctJudgeByRefId[oneTwin.conjunctRefId]([{ find: oneTwin.find, replace: oneTwin.replace }], (verdict) => {
					reportedCount += 1;
					harness.ok(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !verdict.pass, verdict.detail);
					harness.note(`RED-OBSERVED ${oneTwin.conjunctRefId} twin='${oneTwin.twinName}' → ${verdict.pass ? 'STILL PASSING' : 'FAIL'}: ${verdict.detail}`);
					stepDone();
				})),
			() => {
				harness.equal('every conjunct and every twin reported (a dropped callback fails here)', reportedCount, refIdList.length + TWIN_LIST.length);
				harness.report();
			},
		);
	},
);
