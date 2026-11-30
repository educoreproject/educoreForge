#!/usr/bin/env node
'use strict';

// test-bgJudgedBaseIds.js — BG-JUDGED-BASE (F-45 part 2, D18 "record and refuse", Build 22): a decision block records the
// schema block ids of the source and hub base blocks it judged, and replay refuses a block whose bases have changed unless
// the operator confirms that bridge by name.
//
//   BG-JUDGED-BASE  (a) a re-judge handed both base ids freezes both in the header; (b) the hub base changed → the plain
//                   replay is refused naming hubBaseBlockRefId, frozen and found, "re-judge … or confirm"; (c) the same for
//                   the source base; (d) a changed base CONFIRMED for this bridge replays and the run report records the
//                   confirmation with both ids; (e) unchanged bases replay: zero judge calls, the same edges, status matched;
//                   (f) a block frozen with no base ids (every block before this build) replays as before and the run report
//                   says unprotected; (g) a run handed only one of the two ids is refused by name; (h) a block that records
//                   its bases, replayed by a caller that hands none, is refused by name.
//
// Run: node lib/bridge-framework/test/test-bgJudgedBaseIds.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- BG-JUDGED-BASE: decision blocks record the base blocks they judged; replay refuses a changed base

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

EXIT STATUS
     0 all conjuncts PASS and every conjunct was observed RED under its twin;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const path = require('path');
const scenarioLib = require('./testSupport/toyBridgeScenario');
const { frameworkMutationTwin, edgesOf, blockOf } = require('./testSupport/bridgeTwinFactories');
const { runGateFamily } = require(path.join(__dirname, '..', '..', 'forge-framework', 'test', 'testSupport', 'gateSuiteRunner'));
const { makeTwinRegistry } = require(path.join(__dirname, '..', '..', 'forge-framework', 'roundTripHarness', 'twinRegistry'));

const twinRegistry = makeTwinRegistry();
const GATE_ID = 'BG-JUDGED-BASE';
const FRAMEWORK_FILE = 'bridge-framework.js';
const BRIDGE_NAME = 'toyCrosswalkPlugin';
const SOURCE_BASE_A = 'a'.repeat(64);
const HUB_BASE_B = 'b'.repeat(64);
const CHANGED_BASE_C = 'c'.repeat(64);

const refusalTextOf = (outcome) => String((outcome && (outcome.constructionError || outcome.runError || outcome.thrownFromRun)) || '');
const sortedEdgeText = (outcome) => edgesOf(outcome).map((oneEdge) => JSON.stringify(oneEdge)).sort().join('\n');
const judgedBaseCheckOf = (outcome) => (outcome && outcome.runReport && outcome.runReport.counts ? outcome.runReport.counts.judgedBaseCheck : undefined);

// twoRuns — freeze (re-judge, debug judge) with firstConfig laid over the toy config, then a plain replay on the same stores
// with secondConfig laid over it
const twoRuns = ({ firstConfig, secondConfig }) => (scenario, callback) => {
	scenario.spec.config = { ...scenario.spec.config, ...firstConfig };
	scenario.secondRunConfigOverride = secondConfig;
	scenarioLib.runRejudgeThenMaterialise(scenario, (unusedError, runs) => callback('', runs));
};
const conjunctFor = ({ conjunctId, title, twinName, firstConfig, secondConfig, judge }) => ({
	conjunctId,
	title,
	twinNameList: [twinName],
	evaluate: (scenario, callback) =>
		twoRuns({ firstConfig, secondConfig })(scenario, (unusedError, runs) => {
			const firstRefusal = refusalTextOf(runs.first);
			if (firstRefusal) {
				callback('', { pass: false, detail: `the freezing run was refused: ${firstRefusal.slice(0, 260)}` });
				return;
			}
			callback('', judge(runs));
		}),
});
const refusedWith = (regex) => (runs) => {
	const refusalText = refusalTextOf(runs.second);
	return { pass: Boolean(refusalText) && regex.test(refusalText), detail: (refusalText || `NOT refused: ${edgesOf(runs.second).length} edge(s) replayed; check ${JSON.stringify(judgedBaseCheckOf(runs.second))}`).slice(0, 360) };
};
const succeededWith = (check) => (runs) => {
	const refusalText = refusalTextOf(runs.second);
	if (refusalText) {
		return { pass: false, detail: `the replay was refused: ${refusalText.slice(0, 320)}` };
	}
	return check(runs);
};
const BOTH_BASES = { sourceBaseBlockRefId: SOURCE_BASE_A, hubBaseBlockRefId: HUB_BASE_B };

const conjunctList = [
	conjunctFor({
		conjunctId: 'a_rejudgeRecordsBothBaseIds',
		title: 'a re-judge handed both base ids freezes both in the block header',
		twinName: 'baseIdsNotFrozen',
		firstConfig: BOTH_BASES,
		secondConfig: BOTH_BASES,
		judge: (runs) => {
			const header = blockOf(runs.first).header;
			return { pass: header.sourceBaseBlockRefId === SOURCE_BASE_A && header.hubBaseBlockRefId === HUB_BASE_B, detail: `header source ${header.sourceBaseBlockRefId}; hub ${header.hubBaseBlockRefId}` };
		},
	}),
	conjunctFor({
		conjunctId: 'b_hubBaseChangedRefused',
		title: 'the hub base changed since the judgment → the plain replay is refused naming hubBaseBlockRefId, frozen and found, "re-judge or confirm"',
		twinName: 'judgedBaseNotCompared',
		firstConfig: BOTH_BASES,
		secondConfig: { ...BOTH_BASES, hubBaseBlockRefId: CHANGED_BASE_C },
		judge: refusedWith(new RegExp(`judged base changed: hubBaseBlockRefId \\(block ${HUB_BASE_B}, run ${CHANGED_BASE_C}\\).*re-judge \\(--rebridge\\) or confirm \\(--confirmJudgedBaseChange=${BRIDGE_NAME}\\)`)),
	}),
	conjunctFor({
		conjunctId: 'c_sourceBaseChangedRefused',
		title: 'the source base changed since the judgment → the plain replay is refused naming sourceBaseBlockRefId, frozen and found',
		twinName: 'onlyHubBaseCompared',
		firstConfig: BOTH_BASES,
		secondConfig: { ...BOTH_BASES, sourceBaseBlockRefId: CHANGED_BASE_C },
		judge: refusedWith(new RegExp(`judged base changed: sourceBaseBlockRefId \\(block ${SOURCE_BASE_A}, run ${CHANGED_BASE_C}\\)`)),
	}),
	conjunctFor({
		conjunctId: 'd_confirmedChangeReplaysAndIsReported',
		title: 'a changed base CONFIRMED for this bridge replays, and the run report records the confirmation with frozen and found ids',
		twinName: 'confirmationIgnored',
		firstConfig: BOTH_BASES,
		secondConfig: { ...BOTH_BASES, hubBaseBlockRefId: CHANGED_BASE_C, confirmJudgedBaseChangeBridgeNameList: [BRIDGE_NAME] },
		judge: succeededWith((runs) => {
			const check = judgedBaseCheckOf(runs.second);
			const pass = Boolean(check) && check.status === 'confirmedChange' && check.changedList.length === 1 && check.changedList[0].headerName === 'hubBaseBlockRefId' && check.changedList[0].frozen === HUB_BASE_B && check.changedList[0].found === CHANGED_BASE_C && edgesOf(runs.second).length > 0;
			return { pass, detail: `check ${JSON.stringify(check)}; edges ${edgesOf(runs.second).length}` };
		}),
	}),
	conjunctFor({
		conjunctId: 'e_unchangedBasesReplay',
		title: 'unchanged bases replay: zero judge calls, the same edges, status matched',
		twinName: 'equalBasesReportedAsChanged',
		firstConfig: BOTH_BASES,
		secondConfig: BOTH_BASES,
		judge: succeededWith((runs) => {
			const check = judgedBaseCheckOf(runs.second);
			const asked = runs.second.runReport.counts.judgeSpend.asked;
			const sameEdges = sortedEdgeText(runs.first) === sortedEdgeText(runs.second);
			return { pass: Boolean(check) && check.status === 'matched' && asked === 0 && sameEdges && edgesOf(runs.second).length > 0, detail: `check ${JSON.stringify(check)}; asked ${asked}; identical ${sameEdges}` };
		}),
	}),
	conjunctFor({
		conjunctId: 'f_blockWithoutBaseIdsReplaysUnprotected',
		title: 'a block frozen with no base ids (every stored block today) carries no such header key, replays as before, and the run report says unprotected',
		twinName: 'absentBaseIdsTreatedAsChanged',
		firstConfig: {},
		secondConfig: BOTH_BASES,
		judge: succeededWith((runs) => {
			const header = blockOf(runs.first).header;
			const check = judgedBaseCheckOf(runs.second);
			const keyAbsent = !Object.prototype.hasOwnProperty.call(header, 'sourceBaseBlockRefId') && !Object.prototype.hasOwnProperty.call(header, 'hubBaseBlockRefId');
			return { pass: keyAbsent && Boolean(check) && check.status === 'unprotected', detail: `header keys absent ${keyAbsent}; check ${JSON.stringify(check)}` };
		}),
	}),
	conjunctFor({
		conjunctId: 'g_oneBaseIdOnlyRefused',
		title: 'a run handed only one of the two base ids is refused by name (never half-recorded)',
		twinName: 'partialBaseIdsAdmitted',
		firstConfig: {},
		secondConfig: { sourceBaseBlockRefId: SOURCE_BASE_A },
		judge: refusedWith(/handed sourceBaseBlockRefId and hubBaseBlockRefId as one pair/),
	}),
	conjunctFor({
		conjunctId: 'h_protectedBlockReplayedWithoutBaseIdsRefused',
		title: 'a block that records its bases, replayed by a caller that hands none, is refused by name',
		twinName: 'missingRunBaseIdsTreatedAsMatch',
		firstConfig: BOTH_BASES,
		secondConfig: { sourceBaseBlockRefId: undefined, hubBaseBlockRefId: undefined },
		judge: refusedWith(/records the base blocks it judged, but this run names none/),
	}),
];

frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'a_rejudgeRecordsBothBaseIds', twinName: 'baseIdsNotFrozen', fileName: FRAMEWORK_FILE, find: '\t\t\t\t\tif (runJudgedBase.recorded) {\n\t\t\t\t\t\tObject.assign(header, runJudgedBase.baseBlockRefIdByHeaderName);', replace: '\t\t\t\t\tif (false) {\n\t\t\t\t\t\tObject.assign(header, runJudgedBase.baseBlockRefIdByHeaderName);' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'b_hubBaseChangedRefused', twinName: 'judgedBaseNotCompared', fileName: FRAMEWORK_FILE, find: '\t\t\t\t\t\tconst judgedBaseChangedList = JUDGED_BASE_HEADER_NAME_LIST.filter(', replace: '\t\t\t\t\t\tconst judgedBaseChangedList = [].filter(' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'c_sourceBaseChangedRefused', twinName: 'onlyHubBaseCompared', fileName: FRAMEWORK_FILE, find: '\t\t\t\t\t\tconst judgedBaseChangedList = JUDGED_BASE_HEADER_NAME_LIST.filter(', replace: "\t\t\t\t\t\tconst judgedBaseChangedList = ['hubBaseBlockRefId'].filter(" });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'd_confirmedChangeReplaysAndIsReported', twinName: 'confirmationIgnored', fileName: FRAMEWORK_FILE, find: 'const changeConfirmed = runJudgedBase.confirmedBridgeNameList.indexOf(bridgeDeclaration.bridgeName) !== -1;', replace: 'const changeConfirmed = false;' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'e_unchangedBasesReplay', twinName: 'equalBasesReportedAsChanged', fileName: FRAMEWORK_FILE, find: '(oneHeaderName) => block.header[oneHeaderName] !== runJudgedBase.baseBlockRefIdByHeaderName[oneHeaderName]', replace: '(oneHeaderName) => true' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'f_blockWithoutBaseIdsReplaysUnprotected', twinName: 'absentBaseIdsTreatedAsChanged', fileName: FRAMEWORK_FILE, find: "\t\t\t\t\t\tif (!blockRecordsJudgedBase) {\n\t\t\t\t\t\t\treport.judgedBaseCheck = { status: 'unprotected' };", replace: "\t\t\t\t\t\tif (false) {\n\t\t\t\t\t\t\treport.judgedBaseCheck = { status: 'unprotected' };" });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'g_oneBaseIdOnlyRefused', twinName: 'partialBaseIdsAdmitted', fileName: 'judgedBaseRecord.js', find: '\tif (suppliedCount !== JUDGED_BASE_HEADER_NAME_LIST.length) {', replace: '\tif (false) {' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'h_protectedBlockReplayedWithoutBaseIdsRefused', twinName: 'missingRunBaseIdsTreatedAsMatch', fileName: FRAMEWORK_FILE, find: '\t\t\t\t\t\tif (!runJudgedBase.recorded) {\n\t\t\t\t\t\t\tnext(refuse.byName(', replace: '\t\t\t\t\t\tif (false) {\n\t\t\t\t\t\t\tnext(refuse.byName(' });

const gateDeclarationList = [{ gateId: GATE_ID, title: 'decision blocks record the base blocks they judged; replay refuses a changed base unless confirmed', conjunctList }];

runGateFamily(
	{ harness, familyName: GATE_ID, gateDeclarationList, twinRegistry, makeSubject: scenarioLib.makeScenario, cloneSubject: scenarioLib.cloneScenario, expectedConjunctCount: 8, expectedTwinCount: 8 },
	() => harness.report(),
);
