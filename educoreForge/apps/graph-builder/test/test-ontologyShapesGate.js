#!/usr/bin/env node
'use strict';

// test-ontologyShapesGate.js — the ontology's shapes in the build (educoreOntologyForge Phase 6).
//   (a) the detail sentence: every row kind written and read back; text with separators and quotes survives; malformed refused
//   (b) which ontology: the manifest's ontology base block picks the snapshot stating its version; none → notRun; wrong → refused
//   (c) the stage end to end over the graph-view fixture graph (real pySHACL): one row per shape in the file, 13 pass, the two
//       deactivated notRun with the file's reason; the identity row carries the grouped statement and the agreement
//   (d) plants: a clue without its caveat fails GraphClueShape; a duplicate anywhere, or a sample the statement and the shape
//       read differently, fails the identity row
//   (e) determinism: two runs over the same graph give byte-identical graph rows (runSeconds rides the row object only)
//   (f) D13 both ways: a failed shape row never stops a build and the graph is retained; any other failed gate still stops it
//   (g) twins: the attest-only filter removed (a shape fail stops the build); the identity agreement removed (a disagreement passes)
// Run: node apps/graph-builder/test/test-ontologyShapesGate.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the ontology's shapes in the build: one attest-only row per shape (educoreOntologyForge Phase 6)
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();
const vocabulary = require('../../../lib/vocabulary/vocabulary');
const moduleDouble = require('../../../lib/forge-framework/test/testSupport/moduleDouble');
const { loadBuildJsDouble } = require('../../../lib/bridge-framework/test/testSupport/bridgeTwinFactories');
const graphView = require('../../../lib/graph-view/graph-view');
const identityGrouping = require('../../../lib/shape-check/lib/identityGrouping');
const { resolveBundle } = require('../apps/forger');

const GATE_PATH = path.join(__dirname, '..', 'lib', 'ontology-shapes-gate.js');
const BUILD_JS_PATH = path.join(__dirname, '..', 'lib', 'build.js');
const FINISHER_PATH = path.join(__dirname, '..', 'apps', 'replay-manager', 'lib', 'finishing', 'lib', 'build-attestation-finisher.js');
const gateLib = require(GATE_PATH);
const buildLib = require(BUILD_JS_PATH);
const FIXTURE_GRAPH = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'lib', 'graph-view', 'test', 'fixtures', 'fixtureGraph.json'), 'utf8'));
const IDENTITY_RULE = require('../../../lib/shape-check/identityRule.json');
const GATE_RULES = require('../lib/ontologyShapesGateRules.json');
const silentXLog = { status: () => {}, result: () => {}, error: () => {}, verbose: () => {} };
const scratchDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'ontologyShapesGate-'));
const shaOf = (cypherText) => crypto.createHash('sha256').update(cypherText, 'utf8').digest('hex');
const { NOT_RUN, PASS, FAIL } = vocabulary.BUILD_ATTESTATION_VERDICT;
const ONTOLOGY_MEMBER = { subject: 'educoredmeontology@0_4_base', kind: vocabulary.SCHEMA_BLOCK_KIND.STANDARD_BASE, position: 0 };

const source04 = gateLib.ontologySourceForVersion({ ontologyVersion: '0.4', resolveBundle });
const loaded = graphView.loadViewRule({ ontologyTurtleText: fs.readFileSync(source04.ontologyFilePath, 'utf8'), shapesTurtleText: fs.readFileSync(source04.shapesFilePath, 'utf8') });
const prepared = graphView.prepareExport({ viewRule: loaded.viewRule });
const identityStatementTextOf = (sampleSize) => identityGrouping.identityStatementOf({ viewRule: loaded.viewRule, graphNames: prepared.graphNames, identityRule: IDENTITY_RULE, sampleSize }).cypherText;
const answerNamed = (statementName) => FIXTURE_GRAPH.answerBySha[Object.keys(FIXTURE_GRAPH.answerBySha).find((shaText) => FIXTURE_GRAPH.answerBySha[shaText].statementName === statementName)];
// the fixture's sample as the CUT graph holds it (the fixture keeps the demo graph's 1000 sample names but only the meanings it
// was cut to), and their kinds as their meaning rows store them: the identity statement's honest answer over this graph
const kindColumnIndex = 1;
const fixtureMeaningRowList = answerNamed('meaningPage').rowList;
const SAMPLE_ID_LIST = answerNamed('identitySampleMemberList').rowList[0][0].filter((meaningId) => fixtureMeaningRowList.some((oneRow) => oneRow[0] === meaningId));
const sampleTermCount = fixtureMeaningRowList.filter((oneRow) => SAMPLE_ID_LIST.indexOf(oneRow[0]) !== -1 && oneRow[kindColumnIndex] === 'term').length;
const groupingAnswerOf = ({ meaningCount, termCount, duplicateGroupList }) => [[false, meaningCount - termCount - duplicateGroupList.reduce((soFar, oneGroup) => soFar + oneGroup.length - 1, 0), meaningCount - termCount, duplicateGroupList], [true, termCount, termCount, []]];

// the fixture graph answers every view statement; the two identity statements are answered by the scenario
const queryFunctionOf = ({ wholeAnswer, sampleAnswer, answerEdit }) => ({ cypherText }, callback) => {
	if (cypherText === identityStatementTextOf(null)) {
		return callback('', { rowList: wholeAnswer });
	}
	if (cypherText === identityStatementTextOf(GATE_RULES.identitySampleSize)) {
		return callback('', { rowList: sampleAnswer });
	}
	const answer = FIXTURE_GRAPH.answerBySha[shaOf(cypherText)];
	if (!answer) {
		return callback(`the fixture graph holds no answer for ${cypherText.slice(0, 100)}`);
	}
	return callback('', { rowList: answerEdit ? answerEdit({ statementName: answer.statementName, rowList: JSON.parse(JSON.stringify(answer.rowList)) }) : answer.rowList });
};
const CLEAN_SCENARIO = {
	wholeAnswer: groupingAnswerOf({ meaningCount: 131835, termCount: 24264, duplicateGroupList: [] }),
	sampleAnswer: groupingAnswerOf({ meaningCount: SAMPLE_ID_LIST.length, termCount: sampleTermCount, duplicateGroupList: [] }),
};
const runStage = ({ candidate = gateLib, scenario }, done) => {
	candidate.checkOntologyShapes({ ontologySource: source04, queryFunction: queryFunctionOf(scenario), workDirPath: fs.mkdtempSync(path.join(scratchDirPath, 'run-')), xLog: silentXLog, getConfig: process.global.getConfig }, done);
};
const rowNamed = (rowList, shapeCurie) => rowList.find((oneRow) => oneRow.gate === `ontologyShape:${shapeCurie}`);
const factsOf = (oneRow) => gateLib.detailFactsOf(oneRow.detail);

const taskList = new taskListPlus();

taskList.push((args, next) => {
	harness.section('(a) the detail sentence: written in a fixed order, read back exactly');
	const ranFacts = { rowKind: 'shapeRan', shape: 'edc:MeaningShape', verdict: 'fail', focusNodeCount: 131835, violationCount: 138, leftOut: 'claim:unmintableAbsoluteStableId 26', method: 'pySHACL 0.40.2; "quoted" and = signs' };
	const sentence = gateLib.detailSentenceOf(ranFacts);
	harness.equal('a ran row reads back to its facts (separators and quotes inside a value survive)', JSON.stringify(gateLib.detailFactsOf(sentence)), JSON.stringify(ranFacts));
	harness.match('the sentence begins with the shape and its verdict', sentence, /^shape="edc:MeaningShape"; verdict="fail"; focusNodeCount=131835; violationCount=138; leftOut=/);
	['identityShapeRan', 'shapeNotRun', 'stageNotRun'].forEach((rowKind) => {
		const valueByName = gateLib.DETAIL_FIELD_LIST_BY_ROW_KIND[rowKind].reduce((soFar, fieldName) => ({ ...soFar, [fieldName]: fieldName.endsWith('Count') ? 3 : `${fieldName} text; with "a quote"` }), {});
		harness.equal(`a ${rowKind} row reads back`, JSON.stringify(gateLib.detailFactsOf(gateLib.detailSentenceOf({ rowKind, ...valueByName }))), JSON.stringify({ rowKind, ...valueByName }));
	});
	harness.match('a missing field is refused by name', gateLib.detailSentenceOf({ ...ranFacts, method: undefined }).refusalText, /method is undefined/);
	harness.match('a stray field is refused by name', gateLib.detailSentenceOf({ ...ranFacts, runSeconds: 4 }).refusalText, /runSeconds is not one of them/);
	harness.match('a sentence that is no row kind is refused', gateLib.detailFactsOf('shape="x"; verdict="pass"').refusalText, /no row kind/);
	harness.match('text that does not parse is refused', gateLib.detailFactsOf('shape=x').refusalText, /does not parse/);
	next('', args);
});

taskList.push((args, next) => {
	harness.section('(a2) the identity statement: written from the view rule, refused when it cannot be');
	const made = identityGrouping.identityStatementOf({ viewRule: loaded.viewRule, graphNames: prepared.graphNames, identityRule: IDENTITY_RULE, sampleSize: null });
	harness.equal('the identity slots are the hub-named edges edc:MeaningIdentityShape uses, in file order', JSON.stringify(made.slotCurieList), JSON.stringify(['edc:termSlot', 'edc:domainSlot', 'edc:propertySlot', 'edc:valueSlot', 'edc:qualifierSlot']));
	harness.match('the whole-graph statement groups every meaning by hub and slot fillers', made.cypherText, /^MATCH \(m:HubReference\)\nMATCH \(m\)-\[:IN_HUB\]->\(h:HubDefinition\)\nOPTIONAL MATCH \(m\)-\[s\]->\(t\) WHERE type\(s\) IN \['HAS_' \+ h\.hubName \+ '_TERM', /);
	harness.match('the sample statement reads the first N in graph-view\'s sample order', identityStatementTextOf(1000), /^MATCH \(m:HubReference\) WITH m ORDER BY m\.addressSignature LIMIT 1000\n/);
	harness.match('a sample size of 0 is refused', identityGrouping.identityStatementOf({ viewRule: loaded.viewRule, graphNames: prepared.graphNames, identityRule: IDENTITY_RULE, sampleSize: 0 }).refusalText, /null \(every meaning\) or a whole number, no default/);
	harness.match('an identity shape the ontology does not hold active is refused', identityGrouping.identityStatementOf({ viewRule: loaded.viewRule, graphNames: prepared.graphNames, identityRule: { ...IDENTITY_RULE, identityShapeCurie: 'edc:HubShape' }, sampleSize: null }).refusalText, /edc:HubShape is no active shape/);
	harness.match('a malformed answer is refused', identityGrouping.identityGroupingOf({ answerRowList: [[false, 1]] }).refusalText, /not rows of \[isTerm, identityCount, meaningCount, duplicateGroupList\]/);
	const grouping = identityGrouping.identityGroupingOf({ answerRowList: [[false, 2, 3, [['b', 'a']]], [true, 1, 1, []]] });
	harness.equal('a grouping counts kinds and lists every duplicated meaning', JSON.stringify([grouping.meaningCount, grouping.nonTermMeaningCount, grouping.termMeaningCount, grouping.identityCount, grouping.duplicatedMeaningIdList]), JSON.stringify([4, 3, 1, 3, ['a', 'b']]));
	harness.equal('the shape and the statement agree when they name the same meanings', identityGrouping.identityAgreementOf({ sampleGrouping: grouping, identityShapeRun: { focusNodeCount: 4, violationList: [{ focusNode: 'a' }, { focusNode: 'b' }, { focusNode: 'a' }] } }), '');
	harness.match('and disagree, naming both sides, when they do not', identityGrouping.identityAgreementOf({ sampleGrouping: grouping, identityShapeRun: { focusNodeCount: 4, violationList: [{ focusNode: 'c' }] } }), /1 meaning\(s\) the shape reports and the statement does not group, e\.g\. c; 2 meaning\(s\) the statement groups and the shape does not report/);
	next('', args);
});

taskList.push((args, next) => {
	harness.section('(b) which ontology: the manifest\'s ontology base block names the snapshot');
	harness.match('0.4 is snapshot 02', source04.shapesFilePath || source04.error, /standardSourceData\/02\/educoreOntologyShapes\.ttl$/);
	harness.equal('the manifest\'s 0_4 member resolves to the same files', JSON.stringify(gateLib.ontologySourceOf({ memberList: [ONTOLOGY_MEMBER], resolveBundle })), JSON.stringify(source04));
	harness.match('0_1 is snapshot 01', gateLib.ontologySourceOf({ memberList: [{ ...ONTOLOGY_MEMBER, subject: 'educoredmeontology@0_1_base' }], resolveBundle }).shapesFilePath, /standardSourceData\/01\//);
	harness.match('a version no snapshot states is refused, naming it', gateLib.ontologySourceOf({ memberList: [{ ...ONTOLOGY_MEMBER, subject: 'educoredmeontology@9_9_base' }], resolveBundle }).error, /0 snapshots of educoredmeontology state version 9_9/);
	harness.match('two ontology base blocks are refused', gateLib.ontologySourceOf({ memberList: [ONTOLOGY_MEMBER, { ...ONTOLOGY_MEMBER, position: 1 }], resolveBundle }).error, /2 educoredmeontology base blocks/);
	harness.match('no ontology member is notRun, with the reason', gateLib.ontologySourceOf({ memberList: [{ subject: 'ceds@14_0_0_0_base', kind: 'standardBase', position: 0 }], resolveBundle }).notRunReasonText, /holds no educoredmeontology base block/);
	gateLib.runOntologyShapesGate({ containerHandle: null, ontologyShapesSpec: { memberList: [] }, reportDirPath: null, xLog: silentXLog, resolveBundle }, (stageError, rowList) => {
		const facts = rowList && rowList.length === 1 ? factsOf(rowList[0]) : {};
		harness.ok('a manifest without the ontology gets ONE row, ontologyShape:stage, notRun with the reason', !stageError && rowList.length === 1 && rowList[0].gate === 'ontologyShape:stage' && rowList[0].verdict === NOT_RUN && facts.rowKind === 'stageNotRun' && /no educoredmeontology base block/.test(facts.reason), stageError || JSON.stringify(rowList));
		gateLib.runOntologyShapesGate({ containerHandle: null, ontologyShapesSpec: {}, reportDirPath: null, xLog: silentXLog, resolveBundle }, (specError) => {
			harness.match('a spec without memberList is refused', specError, /needs ontologyShapesSpec \{ memberList \}/);
			next('', args);
		});
	});
});

taskList.push((args, next) => {
	harness.section('(c) the stage over the fixture graph: one row per shape in the file');
	runStage({ scenario: CLEAN_SCENARIO }, (stageError, checked) => {
		if (stageError) {
			next(stageError);
			return;
		}
		const rowList = checked.rowList;
		harness.equal('15 rows: one per shape in the shapes file', rowList.length, 15);
		harness.equal('13 active shapes pass', rowList.filter((oneRow) => oneRow.verdict === PASS).length, 13);
		['edc:HubShape', 'edc:SlotInOwnHubShape'].forEach((shapeCurie) => {
			const oneRow = rowNamed(rowList, shapeCurie);
			harness.ok(`${shapeCurie} is notRun, with the file's own reason`, oneRow && oneRow.verdict === NOT_RUN && /^deactivated in the shapes file: .*edc:playedBy/.test(factsOf(oneRow).reason), oneRow && oneRow.detail);
		});
		harness.ok('every row is named ontologyShape:<curie> and every detail parses back', rowList.every((oneRow) => gateLib.isAttestOnlyGateName(oneRow.gate) && !factsOf(oneRow).refusalText), JSON.stringify(rowList.map((oneRow) => oneRow.gate)));
		const vacuousList = rowList.filter((oneRow) => oneRow.verdict !== NOT_RUN && factsOf(oneRow).focusNodeCount === 0).map((oneRow) => oneRow.gate);
		harness.equal('no vacuous pass: every active shape checks at least one node of the fixture graph (which holds each target)', vacuousList.join(', '), '');
		harness.equal('JudgmentShape reads the judgments, which enter the view through edc:reportsJudgment', factsOf(rowNamed(rowList, 'edc:JudgmentShape')).focusNodeCount, 7);
		const elementFacts = factsOf(rowNamed(rowList, 'edc:ElementShape'));
		harness.ok('ElementShape checked 55 nodes and names its method', elementFacts.focusNodeCount === 55 && /^pySHACL 0\.40\.2 with rdflib 7\.6\.0, ontology 0\.4/.test(elementFacts.method), JSON.stringify(elementFacts));
		const identityFacts = factsOf(rowNamed(rowList, IDENTITY_RULE.identityShapeCurie));
		harness.ok(`the sample, cut with the fixture graph, holds ${SAMPLE_ID_LIST.length} meanings`, SAMPLE_ID_LIST.length > 1);
		harness.match('the identity row carries the grouped statement over every meaning, and the agreement on the sample', identityFacts.identity, /keyed 131835 meanings \(107571 non-term, 24264 term\) to 131835 identities, 0 duplicate group\(s\); on the sample of 1000 it and the shape agree$/);
		harness.ok('runSeconds rides each ran row object', rowList.filter((oneRow) => oneRow.verdict !== NOT_RUN).every((oneRow) => typeof oneRow.runSeconds === 'number'));
		next('', { ...args, cleanRowList: rowList });
	});
});

taskList.push((args, next) => {
	harness.section('(d) plants: each is reported in its row');
	const caveatIndex = 1 + prepared.graphNames.clue.partNameList.length - 1 + prepared.graphNames.clue.nodePropertyRowList.findIndex((oneRow) => oneRow.curie === 'edc:caveat');
	const clueScenario = { ...CLEAN_SCENARIO, answerEdit: ({ statementName, rowList }) => (statementName === 'graphClueList' ? rowList.map((oneRow, rowIndex) => (rowIndex === 0 ? oneRow.map((oneValue, columnIndex) => (columnIndex === caveatIndex ? null : oneValue)) : oneRow)) : rowList) };
	const twinGroup = [SAMPLE_ID_LIST[0], SAMPLE_ID_LIST[1]];
	const duplicateScenario = { ...CLEAN_SCENARIO, wholeAnswer: groupingAnswerOf({ meaningCount: 131835, termCount: 24264, duplicateGroupList: [['https://example.org/plantedA', 'https://example.org/plantedB']] }) };
	const disagreementScenario = { ...CLEAN_SCENARIO, sampleAnswer: groupingAnswerOf({ meaningCount: SAMPLE_ID_LIST.length, termCount: sampleTermCount, duplicateGroupList: [twinGroup] }) };
	runStage({ scenario: clueScenario }, (clueError, clueChecked) => {
		const clueRow = clueChecked && rowNamed(clueChecked.rowList, 'edc:GraphClueShape');
		harness.ok('a clue without its caveat: GraphClueShape fails, with one violation', !clueError && clueRow.verdict === FAIL && factsOf(clueRow).violationCount === 1, clueError || (clueRow && clueRow.detail));
		harness.equal('  and only GraphClueShape fails', clueChecked ? clueChecked.rowList.filter((oneRow) => oneRow.verdict === FAIL).length : -1, 1);
		runStage({ scenario: duplicateScenario }, (duplicateError, duplicateChecked) => {
			const duplicateRow = duplicateChecked && rowNamed(duplicateChecked.rowList, IDENTITY_RULE.identityShapeCurie);
			harness.ok('a duplicate anywhere in the graph fails the identity row', !duplicateError && duplicateRow.verdict === FAIL && /1 duplicate group\(s\)/.test(factsOf(duplicateRow).identity), duplicateError || (duplicateRow && duplicateRow.detail));
			runStage({ scenario: disagreementScenario }, (disagreementError, disagreementChecked) => {
				const disagreementRow = disagreementChecked && rowNamed(disagreementChecked.rowList, IDENTITY_RULE.identityShapeCurie);
				harness.ok('a sample the statement groups and the shape does not report fails the identity row, naming the difference', !disagreementError && disagreementRow.verdict === FAIL && /DISAGREE: 2 meaning\(s\) the statement groups and the shape does not report/.test(factsOf(disagreementRow).identity), disagreementError || (disagreementRow && disagreementRow.detail));
				const agreementTwin = moduleDouble.loadWithMutations({ modulePath: GATE_PATH, mutationList: [{ modulePath: GATE_PATH, find: "identityFails = isIdentityShape && (args.wholeGrouping.duplicateGroupList.length > 0 || agreementText !== '');", replace: 'identityFails = isIdentityShape && args.wholeGrouping.duplicateGroupList.length > 0;' }] });
				runStage({ candidate: agreementTwin, scenario: disagreementScenario }, (twinError, twinChecked) => {
					const twinRow = twinChecked && rowNamed(twinChecked.rowList, IDENTITY_RULE.identityShapeCurie);
					harness.ok('twin \'agreementIgnored\' is RED: the disagreement passes', !twinError && twinRow.verdict === PASS, twinError || (twinRow && twinRow.detail));
					const ownSliceTwin = moduleDouble.loadWithMutations({ modulePath: GATE_PATH, mutationList: [{ modulePath: GATE_PATH, find: 'const sliceShapeCurieListOf = (shapeCurie) => (GATE_RULES.sliceGroupList.find(', replace: 'const sliceShapeCurieListOf = (shapeCurie) => ([].find(' }] });
					runStage({ candidate: ownSliceTwin, scenario: CLEAN_SCENARIO }, (ownSliceError, ownSliceChecked) => {
						const judgmentRow = ownSliceChecked && rowNamed(ownSliceChecked.rowList, 'edc:JudgmentShape');
						harness.ok('twin \'everyShapeOnItsOwnSlice\' is RED: JudgmentShape passes having checked nothing', !ownSliceError && judgmentRow.verdict === PASS && factsOf(judgmentRow).focusNodeCount === 0, ownSliceError || (judgmentRow && judgmentRow.detail));
						const strayTwin = moduleDouble.loadWithMutations({ modulePath: GATE_PATH, mutationList: [{ modulePath: GATE_PATH, find: 'const groupedShapeCurieList = GATE_RULES.sliceGroupList.reduce(', replace: "const groupedShapeCurieList = [{ shapeCurieList: ['edc:HubShape'] }].concat(GATE_RULES.sliceGroupList).reduce(" }] });
						runStage({ candidate: strayTwin, scenario: CLEAN_SCENARIO }, (strayError) => {
							harness.match('a slice group naming a shape that is not active is refused by name', strayError, /sliceGroupList names edc:HubShape, which is no active shape of ontology 0\.4/);
							next('', args);
						});
					});
				});
			});
		});
	});
});

taskList.push((args, next) => {
	harness.section('(e) determinism: two runs over the same graph write byte-identical graph rows');
	runStage({ scenario: CLEAN_SCENARIO }, (secondError, secondChecked) => {
		if (secondError) {
			next(secondError);
			return;
		}
		const withoutSeconds = (rowList) => JSON.stringify(rowList.map(({ runSeconds, ...rest }) => rest));
		harness.equal('the row objects agree but for runSeconds', withoutSeconds(secondChecked.rowList), withoutSeconds(args.cleanRowList));
		const finisher = require(FINISHER_PATH)({ vocabulary });
		finisher.emit({ gateResults: args.cleanRowList }, (firstEmitError, firstEmitted) => {
			finisher.emit({ gateResults: secondChecked.rowList }, (secondEmitError, secondEmitted) => {
				const firstText = JSON.stringify(firstEmitted && firstEmitted.nodes);
				harness.ok('the graph rows the finisher writes are byte-identical', !firstEmitError && !secondEmitError && firstText === JSON.stringify(secondEmitted.nodes), firstEmitError || secondEmitError);
				harness.ok('  and carry no runSeconds', firstText.indexOf('runSeconds') === -1);
				harness.equal('  one graph row per shape in the file (unexpected gates kept, expected:false)', firstEmitted.nodes.filter((oneNode) => /ontologyShape:/.test(oneNode.stableId)).length, 15);
				next('', args);
			});
		});
	});
});

// =====================================================================================================================
// (f) D13 both ways, through materialize itself (the doubles test-gateBinding uses)
// =====================================================================================================================
const runMaterialize = ({ candidateBuildLib, shapeRowList, forgeCensusVerdict }, done) => {
	const retainCallList = [];
	const runDirPath = fs.mkdtempSync(path.join(scratchDirPath, 'materialize-'));
	const replayDouble = {
		create: (spec, callback) => callback('', { graphName: 'DEV_shapeStageDouble', boltUrl: 'bolt://double:1' }),
		init: (spec, callback) => callback('', { legacyStringIntegerTotal: 0, legacyStringIntegerCountBySource: {} }),
		retain: (graphHandle, callback) => {
			retainCallList.push(graphHandle.graphName);
			callback('');
		},
		delete: (graphHandle, callback) => callback(''),
		finish: (spec, callback) => callback('', { passportElementId: 'double:passport', writeCount: 1, xorVerified: true, applied: [] }),
	};
	candidateBuildLib.materializeSchemaBlocks(
		{
			xLog: silentXLog,
			replay: replayDouble,
			resolvedSchemaBlocks: [],
			manifestId: 'manifest-double-0001',
			memberCount: 0,
			standardTokens: ['toy'],
			commandLineParameters: { switches: {}, values: {} },
			fidelityGateRunner: (runnerArguments, callback) => callback('', { gate: 'fidelity', verdict: 'notRun', detail: 'double' }),
			storeResolver: () => {},
			storeReader: { getManifest: () => {} },
			roundTripStageRunner: (spec, callback) => callback('', { stageRan: false, disposition: 'double: not run' }),
			roundTripStageSpec: { mode: 'double' },
			frameworkFingerprintList: [],
			embeddingCoverageGateRunner: (spec, callback) => callback('', { gate: 'embeddingCoverage', verdict: 'pass', detail: 'double', missingVectorTotal: 0 }),
			finishReportFilePath: path.join(runDirPath, 'finishReport.json'),
			forgeCensusGateRunner: (spec, callback) => callback('', { gate: 'forgeCensus', verdict: forgeCensusVerdict, detail: 'double' }),
			forgeCensusSpec: { expectationList: [] },
			buildRecipeHash: 'recipe-hash-double',
			ontologyShapesGateRunner: (spec, callback) => callback('', shapeRowList),
			ontologyShapesSpec: { memberList: [ONTOLOGY_MEMBER] },
		},
		(materializeError) => {
			const rowsFilePath = path.join(runDirPath, 'gateAttestationRows.json');
			done({ materializeError, retainCallList, rowsDocument: fs.existsSync(rowsFilePath) ? JSON.parse(fs.readFileSync(rowsFilePath, 'utf8')) : null });
		},
	);
};
const FAILED_SHAPE_ROW = { gate: 'ontologyShape:edc:JudgmentOneRelationShape', verdict: FAIL, detail: 'double: 138 judgments with two relations', runSeconds: 1.5 };

taskList.push((args, next) => {
	harness.section('(f) D13: a failed shape never stops a build; every other failed gate still does');
	runMaterialize({ candidateBuildLib: buildLib, shapeRowList: [FAILED_SHAPE_ROW], forgeCensusVerdict: PASS }, (shapeOnly) => {
		harness.ok('a failed shape row: the build materializes and the graph is RETAINED', !shapeOnly.materializeError && shapeOnly.retainCallList.length === 1, shapeOnly.materializeError);
		harness.ok('  and the fail row is written to gateAttestationRows.json, runSeconds included', !!shapeOnly.rowsDocument && shapeOnly.rowsDocument.gateRowList.some((oneRow) => oneRow.gate === FAILED_SHAPE_ROW.gate && oneRow.verdict === FAIL && oneRow.runSeconds === 1.5));
		runMaterialize({ candidateBuildLib: buildLib, shapeRowList: [FAILED_SHAPE_ROW], forgeCensusVerdict: FAIL }, (bothFail) => {
			harness.ok('a failed forgeCensus beside it: the build is REFUSED and nothing retained', /materialize REFUSED: 1 build gate\(s\) recorded fail/.test(bothFail.materializeError) && bothFail.retainCallList.length === 0, bothFail.materializeError);
			harness.ok('  the refusal names forgeCensus and not the shape', /forgeCensus: double/.test(bothFail.materializeError) && bothFail.materializeError.indexOf('ontologyShape:') === -1, bothFail.materializeError);
			harness.equal('failedGateRefusalFor passes a shape fail by', buildLib.failedGateRefusalFor({ gateResultList: [FAILED_SHAPE_ROW], manifestId: 'm', graphName: 'g' }), '');
			const filterTwin = loadBuildJsDouble({ buildJsPath: BUILD_JS_PATH, mutationList: [{ find: '!ontologyShapesGateLib.isAttestOnlyGateName(oneRow.gate)', replace: 'true' }] });
			runMaterialize({ candidateBuildLib: filterTwin, shapeRowList: [FAILED_SHAPE_ROW], forgeCensusVerdict: PASS }, (twinOutcome) => {
				harness.ok('twin \'attestOnlyFilterRemoved\' is RED: the shape fail stops the build', /materialize REFUSED/.test(twinOutcome.materializeError) && twinOutcome.retainCallList.length === 0, twinOutcome.materializeError);
				const prefixTwin = moduleDouble.loadWithMutations({ modulePath: GATE_PATH, mutationList: [{ modulePath: GATE_PATH, find: "const ATTEST_ONLY_GATE_NAME_PREFIX = 'ontologyShape:';", replace: "const ATTEST_ONLY_GATE_NAME_PREFIX = 'forge';" }] });
				harness.ok('twin \'prefixWidened\' is RED: the one constant decides what is attest-only (forgeCensus would pass by)', prefixTwin.isAttestOnlyGateName('forgeCensus') === true && gateLib.isAttestOnlyGateName('forgeCensus') === false);
				next('', args);
			});
		});
	});
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(scratchDirPath, { recursive: true, force: true });
	harness.report();
});
