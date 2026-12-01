#!/usr/bin/env node
'use strict';

// test-forgeCensusAttestation.js — gate for W-C-21 (PLAN G6; campaign P2): the forgeCensus BuildAttestation row compares
// the forge kit's own counts with the materialised graph, per standard, and fails BY NAME when a code list or code value
// the forge minted is missing from the graph. Pure: the row function and the runner's no-graph branches.
//
// PROVES:
//   (a) live counts equal to the forge's -> pass
//   (b) one option value missing (the graph holds 99 of the forged 100 DmeOptionValue) -> fail naming the standard, the
//       role and both numbers; an edge-type shortfall likewise
//   (c) a forge result with no stats -> notRun naming the standard (never pass)
//   (d) ⟪guardFixes Build 1a⟫ a replay (expectation null) reads notRun for the census half and FAILS on a failing structure
//       check; the runner needs the graph for a replay now (was: notRun without touching one); an absent spec is refused
//   (e) the census Cypher keeps nodes minted outside the kit (hub cards, hub definition, text nodes) out of the count
//   (f) ⟪campaign P4a, G5/G6⟫ a failing structure check (instanceStructure, codeListStructure) fails the row by name, and
//       a passing one is reported in the detail; the row REFUSES to be built without the structure rows (no silent pass)
//   (g) the runner runs exactly the verdict checks of graph-structure-check.js (fulltextIndex since lane BM25; rootOwnership a verdict since
//       forgeClean R2, so every -build fails by name on an orphan)
//   (h) ⟪guardFixes Build 1a, R02-B17⟫ an empty expectation list (nothing forged) -> notRun, never pass
//   (i) ⟪guardFixes Build 1a, F-1, R12-B8, R01-B6⟫ the runner hands the structure checks the frozen source census of a
//       standard whose family declares one: a PESC graph short of its release census fails codeListStructure by name
//   (j) a declared census file that is absent is refused by name
// RED TWINS (in memory, gate double): mismatchIgnored -> (b); statlessReadAsPass -> (c); kitExclusionDropped -> (e);
// structureFailureIgnored -> (f); structureCheckDropped -> (g); replayAnswersWithoutGraph -> (d); emptyReadAsPass -> (h);
// sourceCensusHandedEmpty (the fd2f3e0e line) -> (i); censusRefusalIgnored -> (j).

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: the forgeCensus BuildAttestation row
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const path = require('path');
const { loadBuildJsDouble } = require('../../../lib/bridge-framework/test/testSupport/bridgeTwinFactories');

const GATE_PATH = path.join(__dirname, '..', 'lib', 'forge-census-gate.js');
const gateFor = (mutationList) => (mutationList.length === 0 ? require(GATE_PATH) : loadBuildJsDouble({ buildJsPath: GATE_PATH, mutationList }));

const EXPECTATION = { standardName: 'TOY', nodeCountByRole: { DmeOptionSet: 3, DmeOptionValue: 100, DmeStandardRoot: 1 }, edgeCountByType: { HAS_OPTION_SET: 3, HAS_VALUE: 100 } };
const LIVE_EQUAL = { TOY: { nodeCountByRole: { DmeOptionSet: 3, DmeOptionValue: 100, DmeStandardRoot: 1, DmeExtraUncounted: 7 }, edgeCountByType: { HAS_OPTION_SET: 3, HAS_VALUE: 100 } } };

// ⟪guardFixes Build 1a⟫ a READ session double: answers each Cypher the gate and the structure checks send by its text,
// [] for any it does not name; numbers ride as neo4j Integers do (toNumber)
const fs = require('fs');
const os = require('os');
const neo4jIntegerOf = (oneNumber) => ({ toNumber: () => oneNumber });
const recordOf = (rowObject) => ({ keys: Object.keys(rowObject), get: (columnName) => (typeof rowObject[columnName] === 'number' ? neo4jIntegerOf(rowObject[columnName]) : rowObject[columnName]) });
const sessionDoubleFor = (rowListByCypherText) => ({ run: (cypherText) => Promise.resolve({ records: (rowListByCypherText[cypherText] || []).map(recordOf) }) });
const structureCheckLib = require(path.join(__dirname, '..', 'lib', 'graph-structure-check.js'));
const PESC_GRAPH_ANSWER_BY_CYPHER = (gate) => ({
	[gate.STANDARD_ROOT_IDENTITY_CYPHER]: [{ sourceKey: 'PESC_TOY', standardKey: 'pesctoy', standardFamily: 'PESC' }],
	[structureCheckLib.OPTION_SET_STRUCTURE_CYPHER]: [{ standardName: 'PESC_TOY', optionSetCount: 3, emptyOptionSetCount: 0 }],
	[structureCheckLib.OPTION_VALUE_STRUCTURE_CYPHER]: [{ standardName: 'PESC_TOY', optionValueCount: 40, oneOptionSetValueCount: 40 }],
});
// a scratch forge tree holding one frozen PESC release census: 2 + 2 code lists, 41 codes
const censusTreeRootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'forgeCensusAttestation-'));
fs.mkdirSync(path.join(censusTreeRootPath, 'forges', 'pesctoy', 'lib'), { recursive: true });
fs.writeFileSync(path.join(censusTreeRootPath, 'forges', 'pesctoy', 'lib', 'releaseCensus.json'), JSON.stringify({ census: { namedCodeListCount: 2, anonymousCodeListCount: 2, codeCount: 41 } }));
// ⟪guardFixes Build 5b⟫ the same scratch tree holds PESC_TOY's ownership declaration: a root, its option sets, their values
fs.writeFileSync(path.join(censusTreeRootPath, 'forges', 'pesctoy', 'ownershipRuleDeclaration.json'), JSON.stringify({
	_note: 'toy', kitName: 'pescToyKit', familyStandardNameList: [], rootFiledWithoutEdgeRoleList: [], shareableShapeList: [],
	containmentShapeList: [{ parentRole: 'DmeStandardRoot', edgeType: 'HAS_OPTION_SET', childRole: 'DmeOptionSet', why: 'toy' }, { parentRole: 'DmeOptionSet', edgeType: 'HAS_VALUE', childRole: 'DmeOptionValue', why: 'toy' }],
}));
// the filing rows OWNERSHIP_FILING_CYPHER answers for PESC_TOY: every set under the root by its edge; every value under its set,
// except (when faulted) one value whose set has no edge to it
const BASE_MARKS = Object.freeze({ standardLayerLabelled: false, standardBaseLabelled: true, layerKey: null, layerVersion: null });
const ownershipFilingRowListFor = ({ faulted }) => [
	{ childStandardName: 'PESC_TOY', childRole: 'DmeStandardRoot', filingState: 'parentIdAbsent', parentStandardName: null, parentRole: null, parentEdgeTypeList: [], ...BASE_MARKS, nodeCount: 1, firstStableId: 'pt:root' },
	{ childStandardName: 'PESC_TOY', childRole: 'DmeOptionSet', filingState: 'parentIdResolved', parentStandardName: 'PESC_TOY', parentRole: 'DmeStandardRoot', parentEdgeTypeList: ['HAS_OPTION_SET'], ...BASE_MARKS, nodeCount: 3, firstStableId: 'pt:s1' },
	{ childStandardName: 'PESC_TOY', childRole: 'DmeOptionValue', filingState: 'parentIdResolved', parentStandardName: 'PESC_TOY', parentRole: 'DmeOptionSet', parentEdgeTypeList: ['HAS_VALUE'], ...BASE_MARKS, nodeCount: faulted ? 39 : 40, firstStableId: 'pt:s1/v01' },
].concat(faulted ? [{ childStandardName: 'PESC_TOY', childRole: 'DmeOptionValue', filingState: 'parentIdResolved', parentStandardName: 'PESC_TOY', parentRole: 'DmeOptionSet', parentEdgeTypeList: [], ...BASE_MARKS, nodeCount: 1, firstStableId: 'pt:s2/v07' }] : []);

const conjunctJudgeByRefId = {
	a_equalCountsPass: (mutationList, done) => {
		const row = gateFor(mutationList).forgeCensusRowFor({ expectationList: [EXPECTATION], liveByStandardName: LIVE_EQUAL, structureCheckRowList: [] });
		done({ pass: row.verdict === 'pass' && row.gate === 'forgeCensus', detail: `${row.verdict}: ${row.detail}` });
	},
	b_missingValueFailsByName: (mutationList, done) => {
		const gate = gateFor(mutationList);
		const nodeRow = gate.forgeCensusRowFor({ structureCheckRowList: [], expectationList: [EXPECTATION], liveByStandardName: { TOY: { ...LIVE_EQUAL.TOY, nodeCountByRole: { ...LIVE_EQUAL.TOY.nodeCountByRole, DmeOptionValue: 99 } } } });
		const edgeRow = gate.forgeCensusRowFor({ structureCheckRowList: [], expectationList: [EXPECTATION], liveByStandardName: { TOY: { ...LIVE_EQUAL.TOY, edgeCountByType: { HAS_OPTION_SET: 3 } } } });
		done({ pass: nodeRow.verdict === 'fail' && /TOY: role DmeOptionValue: forged 100, graph 99/.test(nodeRow.detail) && edgeRow.verdict === 'fail' && /edge HAS_VALUE: forged 100, graph 0/.test(edgeRow.detail), detail: `${nodeRow.detail} | ${edgeRow.detail}` });
	},
	c_statlessIsNotRun: (mutationList, done) => {
		const row = gateFor(mutationList).forgeCensusRowFor({ expectationList: [{ standardName: 'TOY' }], liveByStandardName: {}, structureCheckRowList: [] });
		done({ pass: row.verdict === 'notRun' && /no kit stats for TOY/.test(row.detail), detail: `${row.verdict}: ${row.detail}` });
	},
	// ⟪guardFixes Build 1a, F-1⟫ was: a replay read notRun WITHOUT touching a graph. A replay now runs the structure checks
	// (the census half stays notRun, said so), so the runner needs the graph; the pure row carries the replay reading
	d_replayRunsStructureChecks: (mutationList, done) => {
		const gate = gateFor(mutationList);
		const replayPassRow = gate.forgeCensusRowFor({ expectationList: null, liveByStandardName: {}, structureCheckRowList: [{ checkName: 'rootOwnership', verdict: 'pass', detail: 'every node reached' }] });
		const replayFailRow = gate.forgeCensusRowFor({ expectationList: null, liveByStandardName: {}, structureCheckRowList: [{ checkName: 'rootOwnership', verdict: 'fail', detail: 'FAILED — TOY: 2 orphan(s)' }] });
		gate.runForgeCensusGate({ containerHandle: null, forgeCensusSpec: null }, (replayError) =>
			gate.runForgeCensusGate({ containerHandle: null }, (absentError) =>
				done({
					pass: replayPassRow.verdict === 'notRun' && /replay: no forge ran[\s\S]*rootOwnership pass/.test(replayPassRow.detail) && replayFailRow.verdict === 'fail' && /rootOwnership fail: FAILED — TOY: 2 orphan/.test(replayFailRow.detail) && /container handle carries no boltUrl/.test(String(replayError)) && /forgeCensusSpec is REQUIRED/.test(String(absentError)),
					detail: `replay pass-structure: ${replayPassRow.verdict}; replay fail-structure: ${replayFailRow.verdict}; runner without a graph: ${replayError || 'answered without reading the graph'} | absent: ${absentError || 'accepted'}`,
				})));
	},
	e_kitOutsidersExcluded: (mutationList, done) => {
		const gate = gateFor(mutationList);
		// ⟪campaign P3, R2 finding⟫ hub cards and the hub definition are outside the kit; DmeEmbedText is INSIDE it (the derivation
		// mints through kit.makeNode, and the kit counts it), so excluding it made every standard read 'forged N, graph 0'
		const missingList = ['HubReference', 'HubDefinition'].filter((oneLabel) => gate.NODE_CENSUS_CYPHER.indexOf(`NOT n:\`${oneLabel}\``) === -1);
		const wronglyExcluded = gate.NODE_CENSUS_CYPHER.indexOf('NOT n:`DmeEmbedText`') !== -1;
		done({ pass: missingList.length === 0 && !wronglyExcluded, detail: `${missingList.length ? `not excluded: ${missingList.join(', ')}` : 'hub cards and hub definition excluded'}; DmeEmbedText ${wronglyExcluded ? 'WRONGLY excluded' : 'counted (kit-minted)'}` });
	},
	f_structureFailureFailsRow: (mutationList, done) => {
		const gate = gateFor(mutationList);
		const failingRow = gate.forgeCensusRowFor({ expectationList: [EXPECTATION], liveByStandardName: LIVE_EQUAL, structureCheckRowList: [{ checkName: 'instanceStructure', verdict: 'pass', detail: 'ok' }, { checkName: 'codeListStructure', verdict: 'fail', detail: 'FAILED — TOY: 1 of 100 option value(s) lack exactly one owning option set' }] });
		const passingRow = gate.forgeCensusRowFor({ expectationList: [EXPECTATION], liveByStandardName: LIVE_EQUAL, structureCheckRowList: [{ checkName: 'instanceStructure', verdict: 'pass', detail: 'every instance has one declaration and one owner' }] });
		let refusalText = '';
		try { gate.forgeCensusRowFor({ expectationList: [EXPECTATION], liveByStandardName: LIVE_EQUAL }); } catch (rowError) { refusalText = rowError.message; }
		done({ pass: failingRow.verdict === 'fail' && /codeListStructure fail: FAILED — TOY: 1 of 100 option value/.test(failingRow.detail) && passingRow.verdict === 'pass' && /instanceStructure pass: every instance/.test(passingRow.detail) && /structureCheckRowList is REQUIRED/.test(refusalText), detail: `${failingRow.verdict}: ${failingRow.detail} | ${passingRow.verdict} | refusal: ${refusalText || 'none'}` });
	},
	g_runnerRunsEveryVerdictCheck: (mutationList, done) => {
		const gate = gateFor(mutationList);
		// ⟪guardFixes Build 5b⟫ ownershipRule joined the list (was the five checks before it)
		done({ pass: JSON.stringify(gate.STRUCTURE_CHECK_NAME_LIST) === JSON.stringify(['instanceStructure', 'codeListStructure', 'rootOwnership', 'dmeTextField', 'fulltextIndex', 'ownershipRule']), detail: JSON.stringify(gate.STRUCTURE_CHECK_NAME_LIST) });
	},
	// ⟪guardFixes Build 1a, F-1 / R02-B17⟫ a build that forged nothing compared nothing: notRun, never pass
	h_emptyExpectationIsNotRun: (mutationList, done) => {
		const row = gateFor(mutationList).forgeCensusRowFor({ expectationList: [], liveByStandardName: {}, structureCheckRowList: [{ checkName: 'instanceStructure', verdict: 'pass', detail: 'ok' }] });
		done({ pass: row.verdict === 'notRun' && /no standard was forged in this build/.test(row.detail), detail: `${row.verdict}: ${row.detail}` });
	},
	// ⟪guardFixes Build 1a, F-1 / R12-B8, R01-B6⟫ the runner hands the structure checks the FROZEN SOURCE CENSUS of a standard
	// whose family declares one: a graph holding fewer code lists than the release census FAILS by name (was: handed {}, and
	// the row read 'not compared to a source census' under pass)
	i_frozenSourceCensusCompared: (mutationList, done) => {
		const gate = gateFor(mutationList);
		gate.runForgeCensusGateOnSession({ session: sessionDoubleFor(PESC_GRAPH_ANSWER_BY_CYPHER(gate)), forgeCensusSpec: { expectationList: [] }, treeRootPath: censusTreeRootPath }, (gateError, row) => {
			const pass = !gateError && !!row && row.verdict === 'fail' && /codeListStructure fail: FAILED — PESC_TOY: option sets 3 \/ values 40 in the graph, 4 \/ 41 in the source census/.test(row.detail);
			done({ pass, detail: gateError || `${row.verdict}: ${row.detail}` });
		});
	},
	// ⟪guardFixes Build 5b, F-10⟫ the runner reads the bundles' ownership declarations by the graph's roots and the ownershipRule
	// check joins the row: a value its set has no edge to FAILS the row (and so the build) naming the rule and the value; the
	// clean graph's ownershipRule passes; a standard with no declaration fails by name
	k_ownershipRuleBindsTheRow: (mutationList, done) => {
		const gate = gateFor(mutationList);
		const answerFor = (faulted) => ({ ...PESC_GRAPH_ANSWER_BY_CYPHER(gate), [structureCheckLib.OPTION_VALUE_STRUCTURE_CYPHER]: [{ standardName: 'PESC_TOY', optionValueCount: 41, oneOptionSetValueCount: 41 }], [structureCheckLib.OPTION_SET_STRUCTURE_CYPHER]: [{ standardName: 'PESC_TOY', optionSetCount: 4, emptyOptionSetCount: 0 }], [structureCheckLib.OWNERSHIP_FILING_CYPHER]: ownershipFilingRowListFor({ faulted }) });
		gate.runForgeCensusGateOnSession({ session: sessionDoubleFor(answerFor(true)), forgeCensusSpec: null, treeRootPath: censusTreeRootPath }, (faultedError, faultedRow) =>
			gate.runForgeCensusGateOnSession({ session: sessionDoubleFor(answerFor(false)), forgeCensusSpec: null, treeRootPath: censusTreeRootPath }, (cleanError, cleanRow) =>
				gate.runForgeCensusGateOnSession({ session: sessionDoubleFor({ ...answerFor(false), [gate.STANDARD_ROOT_IDENTITY_CYPHER]: [{ sourceKey: 'PESC_TOY', standardKey: 'pesctoy', standardFamily: 'PESC' }, { sourceKey: 'GHOST', standardKey: 'ghosttoy', standardFamily: 'GHOST' }] }), forgeCensusSpec: null, treeRootPath: censusTreeRootPath }, (ghostError, ghostRow) => {
					const pass = !faultedError && !cleanError && !ghostError
						&& faultedRow.verdict === 'fail' && /ownershipRule fail: FAILED — PESC_TOY: R2 — 1 DmeOptionValue node\(s\) are filed under a DmeOptionSet that has no edge to them \(first: pt:s2\/v07\)/.test(faultedRow.detail)
						&& /ownershipRule pass: 1 standard\(s\) \(PESC_TOY\)/.test(cleanRow.detail)
						&& ghostRow.verdict === 'fail' && /ownershipRule fail: FAILED — the declarations did not all load: ownershipRule: GHOST: no ownership declaration at forges\/ghosttoy\/ownershipRuleDeclaration\.json/.test(ghostRow.detail);
					done({ pass, detail: [faultedError || `${faultedRow.verdict}: ${faultedRow.detail}`, cleanError || `${cleanRow.verdict}: ${cleanRow.detail}`, ghostError || `${ghostRow.verdict}: ${ghostRow.detail}`].join(' ||| ') });
				})));
	},
	// a family that DECLARES a census whose file is absent is refused by name, never read as 'nothing to compare'
	j_declaredCensusAbsentRefused: (mutationList, done) => {
		const gate = gateFor(mutationList);
		gate.runForgeCensusGateOnSession({ session: sessionDoubleFor(PESC_GRAPH_ANSWER_BY_CYPHER(gate)), forgeCensusSpec: null, treeRootPath: path.join(censusTreeRootPath, 'noSuchTree') }, (gateError, row) => {
			done({ pass: /frozen source census cannot be read[\s\S]*PESC_TOY: family PESC declares a source census/.test(String(gateError)), detail: gateError || `answered ${row.verdict}: ${row.detail}` });
		});
	},
};
const TWIN_LIST = [
	{ conjunctRefId: 'b_missingValueFailsByName', twinName: 'mismatchIgnored', find: "		return mismatchList.length ? soFar.concat(", replace: "		return false ? soFar.concat(" },
	{ conjunctRefId: 'c_statlessIsNotRun', twinName: 'statlessReadAsPass', find: 'verdict: failedStructureRowList.length ? vocabulary.BUILD_ATTESTATION_VERDICT.FAIL : vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN, detail: `the forge reported no kit stats', replace: 'verdict: vocabulary.BUILD_ATTESTATION_VERDICT.PASS, detail: `the forge reported no kit stats' },
	{ conjunctRefId: 'e_kitOutsidersExcluded', twinName: 'kitExclusionDropped', find: "const OUTSIDE_THE_KIT_LABEL_LIST = Object.freeze(['HubReference', 'HubDefinition']);", replace: "const OUTSIDE_THE_KIT_LABEL_LIST = Object.freeze(['HubDefinition']);" },
	// the P2 list: text nodes excluded although the kit counts them
	{ conjunctRefId: 'e_kitOutsidersExcluded', twinName: 'textNodesExcludedAgain', find: "const OUTSIDE_THE_KIT_LABEL_LIST = Object.freeze(['HubReference', 'HubDefinition']);", replace: "const OUTSIDE_THE_KIT_LABEL_LIST = Object.freeze(['HubReference', 'HubDefinition', vocabulary.EMBED_TEXT_VECTOR.label]);" },
	{ conjunctRefId: 'f_structureFailureFailsRow', twinName: 'structureFailureIgnored', find: "	const failedStructureRowList = structureCheckRowList.filter((oneRow) => oneRow.verdict !== vocabulary.BUILD_ATTESTATION_VERDICT.PASS);", replace: '	const failedStructureRowList = [];' },
	{ conjunctRefId: 'g_runnerRunsEveryVerdictCheck', twinName: 'structureCheckDropped', find: "const STRUCTURE_CHECK_NAME_LIST = Object.freeze(['instanceStructure', 'codeListStructure', 'rootOwnership', 'dmeTextField', 'fulltextIndex', 'ownershipRule']);", replace: "const STRUCTURE_CHECK_NAME_LIST = Object.freeze(['instanceStructure', 'codeListStructure', 'rootOwnership', 'dmeTextField', 'fulltextIndex']);" },
	{ conjunctRefId: 'k_ownershipRuleBindsTheRow', twinName: 'ownershipDeclarationsHandedEmpty', find: '				const ownershipDeclarationLoad = graphStructureCheck.ownershipDeclarationLoadFor({ treeRootPath, standardDefinitionRowList: standardRootRowList });', replace: "				const ownershipDeclarationLoad = { declarationByStandardName: {}, refusal: '' };" },
	// the pre-Build-1a code: an empty expectation list read as pass
	{ conjunctRefId: 'h_emptyExpectationIsNotRun', twinName: 'emptyReadAsPass', find: '		return censusCompared ? vocabulary.BUILD_ATTESTATION_VERDICT.PASS : vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN;', replace: '		return expectationList === null ? vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN : vocabulary.BUILD_ATTESTATION_VERDICT.PASS;' },
	// the pre-Build-1a code: the structure checks handed {} (forge-census-gate.js:100 at fd2f3e0e)
	{ conjunctRefId: 'i_frozenSourceCensusCompared', twinName: 'sourceCensusHandedEmpty', find: 'checkNameList: STRUCTURE_CHECK_NAME_LIST, sourceCodeListCensusByStandard, ownershipDeclarationLoad }', replace: 'checkNameList: STRUCTURE_CHECK_NAME_LIST, sourceCodeListCensusByStandard: {}, ownershipDeclarationLoad }' },
	{ conjunctRefId: 'j_declaredCensusAbsentRefused', twinName: 'censusRefusalIgnored', find: '				if (refusal) {', replace: '				if (false) {' },
	// a replay that skips the structure checks again (the pre-Build-1a early return)
	{ conjunctRefId: 'd_replayRunsStructureChecks', twinName: 'replayAnswersWithoutGraph', find: "	if (!containerHandle || !containerHandle.boltUrl || !containerHandle.password) {\n		callback(`${moduleName}: the container handle carries no boltUrl/password — the census and the structure checks", replace: "	if (forgeCensusSpec === null) {\n		callback('', { gate: GATE_NAME, verdict: 'notRun', detail: 'replay' });\n		return;\n	}\n	if (!containerHandle || !containerHandle.boltUrl || !containerHandle.password) {\n		callback(`${moduleName}: the container handle carries no boltUrl/password — the census and the structure checks" },
];

const refIdList = Object.keys(conjunctJudgeByRefId);
const runSequence = (stepList, whenDone) => {
	const nextStep = (stepIndex) => (stepIndex >= stepList.length ? whenDone() : stepList[stepIndex](() => nextStep(stepIndex + 1)));
	nextStep(0);
};
harness.section('BASELINE — the real gate passes every conjunct');
runSequence(
	refIdList.map((oneRefId) => (stepDone) => conjunctJudgeByRefId[oneRefId]([], (verdict) => { harness.ok(`${oneRefId} PASS`, verdict.pass, verdict.detail); stepDone(); })),
	() => {
		harness.section('THE TWIN SWEEP — each twin OBSERVED RED under a gate double (in memory)');
		runSequence(
			TWIN_LIST.map((oneTwin) => (stepDone) =>
				conjunctJudgeByRefId[oneTwin.conjunctRefId]([{ find: oneTwin.find, replace: oneTwin.replace }], (verdict) => {
					harness.ok(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !verdict.pass, verdict.detail);
					harness.note(`RED-OBSERVED ${oneTwin.conjunctRefId} twin='${oneTwin.twinName}' → ${verdict.pass ? 'STILL PASSING' : 'FAIL'}: ${verdict.detail}`);
					stepDone();
				})),
			() => harness.report(),
		);
	},
);
