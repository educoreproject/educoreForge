#!/usr/bin/env node
'use strict';

// test-bgReplayDigests.js — BG-REPLAY-DIGEST (F-45, F-17a; Build 22 part 1): replay checks the inputs a frozen decision
// block was judged over, not only the version strings and the declaration.
//
//   BG-REPLAY-DIGEST  (a) the evaluation scope file edited after freezing (one more subject left out) → the plain replay is
//                     refused naming subjectScopeDigest, the frozen and the found value; (b) the hub's remodel table edited
//                     after freezing → refused naming remodelTableDigest; (c) the judgment partition file's bytes edited,
//                     declaration untouched → refused by the declared-sha256 check replay now runs; (d) the partition file
//                     edited AND its declared sha256 restated to match → refused by the frozen declarationDigest (the second
//                     link of the pin); (e1) a scoped derived block replays unchanged inputs: zero judge calls, the same
//                     edges; (e2) the same for a partitioned block; (f) PURE: a header that lacks a compared member says
//                     "not recorded in this block", never equal and never an ordinary difference; equal nulls pass; a
//                     difference names both values.
//
// Run: node lib/bridge-framework/test/test-bgReplayDigests.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- BG-REPLAY-DIGEST: replay compares the scope, remodel table and partition file it was judged over

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

EXIT STATUS
     0 all conjuncts PASS and every conjunct was observed RED under its twin;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const scenarioLib = require('./testSupport/toyBridgeScenario');
const instanceScenarioLib = require('./testSupport/toyInstanceScenario');
const { runConjunct, pureConjunct, frameworkMutationTwin, edgesOf } = require('./testSupport/bridgeTwinFactories');
const moduleDouble = require(path.join(__dirname, '..', '..', 'forge-framework', 'test', 'testSupport', 'moduleDouble'));
const { runGateFamily } = require(path.join(__dirname, '..', '..', 'forge-framework', 'test', 'testSupport', 'gateSuiteRunner'));
const { makeTwinRegistry } = require(path.join(__dirname, '..', '..', 'forge-framework', 'roundTripHarness', 'twinRegistry'));

const twinRegistry = makeTwinRegistry();
const GATE_ID = 'BG-REPLAY-DIGEST';
const FRAMEWORK_FILE = 'bridge-framework.js';
const COMPARISON_FILE = 'replayDigestComparison.js';
const PARTITION_FILE = 'judgmentPartition.js';
const DERIVED_PLUGIN_NAME = 'toyDerivedPlugin';
const SUBJECT_LABEL = 'ToyProperty';
const TOY_EMBED_MODEL = 'toy-embed-v1';
const TOY_BUNDLE_DIR = instanceScenarioLib.TOY_BUNDLE_DIR;
const PARTITION_FILE_RELATIVE_PATH = 'bridgeData/toyObjectPartition.tsv';
const RENDERED_PROPERTY_NAME = 'objectPartition';
const EXTRA_PARTITION_ROW = 'OtherRecord\tToy Other\tan object added after freezing\n';
const DIGEST_A = 'a'.repeat(64);
const DIGEST_B = 'b'.repeat(64);

const cloneJson = scenarioLib.cloneJson;
const sha256OfBytes = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const refusalTextOf = (outcome) => String(outcome.constructionError || outcome.runError || outcome.thrownFromRun || '');
const sortedEdgeText = (outcome) => edgesOf(outcome).map((oneEdge) => JSON.stringify(oneEdge)).sort().join('\n');
const comparisonLibFor = (scenario) => (scenario.frameworkMutationList.length ? moduleDouble.loadWithMutations({ modulePath: path.join(scenarioLib.FRAMEWORK_DIR, COMPARISON_FILE), mutationList: scenario.frameworkMutationList }) : require('../replayDigestComparison'));

// ---------------------------------------------------------------------
// shapes: each returns the handles its drift needs (a shape runs once, on the scenario under test)
// ---------------------------------------------------------------------
const derivedShape = (scenario) => {
	scenario.spec.bridge = DERIVED_PLUGIN_NAME;
	scenario.graph.nodeList = scenario.graph.nodeList.map((oneNode) =>
		oneNode.properties.embedding === undefined ? oneNode : { ...oneNode, properties: { ...oneNode.properties, embeddingModelVersion: TOY_EMBED_MODEL } },
	);
};
// the toy derived plugin narrowed by a scope file (absolute scratch path) naming every labelled subject but the first
const scopedShape = (scenario) => {
	derivedShape(scenario);
	const labelledStableIdList = scenario.graph.nodeList.filter((oneNode) => oneNode.labels.indexOf(SUBJECT_LABEL) !== -1).map((oneNode) => oneNode.stableId).sort();
	const scopeFilePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bgReplayDigestScope-')), 'scope.json');
	fs.writeFileSync(scopeFilePath, JSON.stringify(labelledStableIdList.slice(1)));
	const bridgeDeclaration = cloneJson(require(path.join(scenarioLib.FIXTURE_FORGES_DIR, 'toy', 'bridges', `${DERIVED_PLUGIN_NAME}.js`)).bridgeDeclaration);
	bridgeDeclaration.subjectSource = { ...bridgeDeclaration.subjectSource, scopeStableIdListPath: scopeFilePath };
	scenario.pluginModuleOverrides[DERIVED_PLUGIN_NAME] = { ...(scenario.pluginModuleOverrides[DERIVED_PLUGIN_NAME] || {}), bridgeDeclaration };
	return { scopeFilePath, labelledStableIdList };
};
// the toy crosswalk plugin as shipped: it declares remodelTableRef 'toyRemodel'
const crosswalkShape = () => ({});
// the fan-out toy declaring a judgment partition whose file is a scratch copy (absolute path, sha256 stated)
const partitionedShape = (scenario) => {
	const scratchFilePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bgReplayDigestPartition-')), 'toyObjectPartition.tsv');
	fs.copyFileSync(path.join(TOY_BUNDLE_DIR, PARTITION_FILE_RELATIVE_PATH), scratchFilePath);
	instanceScenarioLib.instanceShapeWith((bridgeDeclaration) => {
		bridgeDeclaration.renderingAllowList = { ...bridgeDeclaration.renderingAllowList, subject: bridgeDeclaration.renderingAllowList.subject.concat([RENDERED_PROPERTY_NAME]) };
		bridgeDeclaration.judgmentPartition = {
			kind: 'objectPartitionFile',
			filePath: scratchFilePath,
			sha256: sha256OfBytes(fs.readFileSync(scratchFilePath)),
			instanceObjectPropertyName: 'objectName',
			objectColumnName: 'object',
			partitionLabelColumnName: 'partitionLabel',
			renderedPropertyName: RENDERED_PROPERTY_NAME,
			unpartitionedSubjectRule: { propertyName: 'sharedBlock', valueList: ['ToyMetadata'] },
		};
	})(scenario);
	return { partitionFilePath: scratchFilePath };
};

// judgeThenReplay — freeze with the debug judge, then a plain build (rebridge false) on the SAME stores over a fresh copy
// of the graph, after `drift` has changed what the second run reads
const judgeThenReplay = ({ shape, drift }) => (scenario, callback) => {
	const handles = shape(scenario);
	scenarioLib.runScenario(scenario, (unusedError, first) => {
		const firstRefusal = refusalTextOf(first);
		if (firstRefusal) {
			callback('', { first, second: null, firstRefusal });
			return;
		}
		const second = scenarioLib.cloneScenario(scenario);
		second.stores = scenario.stores;
		second.graph = cloneJson(scenario.graph);
		second.spec.rebridge = false;
		drift(second, handles);
		scenarioLib.runScenario(second, (unusedSecondError, secondOutcome) => callback('', { first, second: secondOutcome, firstRefusal: '' }));
	});
};
const refusedReplayConjunct = ({ conjunctId, title, twinName, shape, drift, regex }) => ({
	conjunctId,
	title,
	twinNameList: [twinName],
	evaluate: (scenario, callback) =>
		judgeThenReplay({ shape, drift })(scenario, (unusedError, runs) => {
			if (runs.firstRefusal) {
				callback('', { pass: false, detail: `the freezing run was refused: ${runs.firstRefusal.slice(0, 200)}` });
				return;
			}
			const refusalText = refusalTextOf(runs.second);
			callback('', { pass: Boolean(refusalText) && regex.test(refusalText), detail: (refusalText || `the replay was NOT refused: ${edgesOf(runs.second).length} edge(s) written onto the changed input`).slice(0, 320) });
		}),
});
const unchangedReplayConjunct = ({ conjunctId, title, twinName, shape }) => ({
	conjunctId,
	title,
	twinNameList: [twinName],
	evaluate: (scenario, callback) =>
		judgeThenReplay({ shape, drift: () => {} })(scenario, (unusedError, runs) => {
			if (runs.firstRefusal) {
				callback('', { pass: false, detail: `the freezing run was refused: ${runs.firstRefusal.slice(0, 200)}` });
				return;
			}
			const refusalText = refusalTextOf(runs.second);
			if (refusalText) {
				callback('', { pass: false, detail: `the unchanged replay was refused: ${refusalText.slice(0, 300)}` });
				return;
			}
			const asked = runs.second.runReport.counts.judgeSpend.asked;
			const sameEdges = sortedEdgeText(runs.first) === sortedEdgeText(runs.second);
			callback('', { pass: asked === 0 && sameEdges && edgesOf(runs.second).length > 0, detail: `asked ${asked}; edges ${edgesOf(runs.first).length} → ${edgesOf(runs.second).length}; identical ${sameEdges}` });
		}),
});

// ---------------------------------------------------------------------
// the drifts
// ---------------------------------------------------------------------
const scopeOneMoreLeftOut = (second, handles) => {
	fs.writeFileSync(handles.scopeFilePath, JSON.stringify(handles.labelledStableIdList.slice(2)));
};
const remodelTableEdited = (second) => {
	const scratchForgesDir = scenarioLib.makeScratchForgesCopy();
	const tablePath = path.join(scratchForgesDir, 'toyhub', 'bridgeData', 'toyRemodel.json');
	const table = JSON.parse(fs.readFileSync(tablePath, 'utf8'));
	table['ToyHub@1.0'].P000012 = { canonicalKey: 'P000098' };
	fs.writeFileSync(tablePath, JSON.stringify(table, null, 2));
	second.forgesDirOverride = scratchForgesDir;
};
const partitionBytesEdited = (second, handles) => {
	fs.appendFileSync(handles.partitionFilePath, EXTRA_PARTITION_ROW);
};
const partitionBytesEditedAndShaRestated = (second, handles) => {
	fs.appendFileSync(handles.partitionFilePath, EXTRA_PARTITION_ROW);
	const bridgeDeclaration = cloneJson(second.pluginModuleOverrides[DERIVED_PLUGIN_NAME].bridgeDeclaration);
	bridgeDeclaration.judgmentPartition.sha256 = sha256OfBytes(fs.readFileSync(handles.partitionFilePath));
	second.pluginModuleOverrides[DERIVED_PLUGIN_NAME] = { ...second.pluginModuleOverrides[DERIVED_PLUGIN_NAME], bridgeDeclaration };
};

// ---------------------------------------------------------------------
// BG-REPLAY-DIGEST
// ---------------------------------------------------------------------
const conjunctList = [
	refusedReplayConjunct({
		conjunctId: 'a_scopeFileEditedRefused',
		title: 'the scope file edited after freezing (one more subject left out) → the plain replay is refused naming subjectScopeDigest, frozen and found',
		twinName: 'replayTakesScopeDigestFromTheBlock',
		shape: scopedShape,
		drift: scopeOneMoreLeftOut,
		regex: /does not match this run: .*subjectScopeDigest \(block [0-9a-f]{64}, run [0-9a-f]{64}\)/,
	}),
	refusedReplayConjunct({
		conjunctId: 'b_remodelTableEditedRefused',
		title: "the hub's remodel table edited after freezing → the plain replay is refused naming remodelTableDigest, frozen and found",
		twinName: 'replayTakesRemodelDigestFromTheBlock',
		shape: crosswalkShape,
		drift: remodelTableEdited,
		regex: /does not match this run: .*remodelTableDigest \(block [0-9a-f]{64}, run [0-9a-f]{64}\)/,
	}),
	refusedReplayConjunct({
		conjunctId: 'c_partitionFileEditedRefused',
		title: 'the judgment partition file edited, declaration untouched → the plain replay is refused by the declared-sha256 check',
		twinName: 'replayDoesNotReadThePartitionFile',
		shape: partitionedShape,
		drift: partitionBytesEdited,
		regex: /cannot be replayed over its judgment partition file: .*has sha256 [0-9a-f]{64} but the declaration states [0-9a-f]{64}/,
	}),
	refusedReplayConjunct({
		conjunctId: 'd_partitionShaRestatedRefusedByDeclarationDigest',
		title: 'the partition file edited AND its declared sha256 restated to match → the plain replay is refused by the frozen declarationDigest',
		twinName: 'skipReVerify',
		shape: partitionedShape,
		drift: partitionBytesEditedAndShaRestated,
		regex: /does not match this run: declarationDigest/,
	}),
	unchangedReplayConjunct({
		conjunctId: 'e1_scopedBlockReplaysUnchangedInputs',
		title: 'a scoped derived block over unchanged inputs replays: zero judge calls, the same edges',
		twinName: 'equalDigestsReportedAsDrift',
		shape: scopedShape,
	}),
	unchangedReplayConjunct({
		conjunctId: 'e2_partitionedBlockReplaysUnchangedInputs',
		title: 'a partitioned block over an unchanged partition file replays: zero judge calls, the same edges',
		twinName: 'replayPartitionReadRefusesEveryFile',
		shape: partitionedShape,
	}),
	pureConjunct({
		conjunctId: 'f_absentMemberSaysNotRecorded',
		title: 'a header lacking a compared member says "not recorded in this block"; equal nulls pass; a difference names both values; a missing run digest is refused',
		twinNameList: ['absentMemberTreatedAsOrdinaryDifference'],
		judge: (scenario) => {
			const comparisonLib = comparisonLibFor(scenario);
			const absent = comparisonLib.replayDigestDriftListFor({ frozenHeader: { remodelTableDigest: null }, runDigestByHeaderName: { subjectScopeDigest: DIGEST_A, remodelTableDigest: null } });
			const equalNulls = comparisonLib.replayDigestDriftListFor({ frozenHeader: { subjectScopeDigest: null, remodelTableDigest: null }, runDigestByHeaderName: { subjectScopeDigest: null, remodelTableDigest: null } });
			const different = comparisonLib.replayDigestDriftListFor({ frozenHeader: { subjectScopeDigest: DIGEST_A, remodelTableDigest: null }, runDigestByHeaderName: { subjectScopeDigest: DIGEST_B, remodelTableDigest: null } });
			const unsupplied = comparisonLib.replayDigestDriftListFor({ frozenHeader: { subjectScopeDigest: null, remodelTableDigest: null }, runDigestByHeaderName: { subjectScopeDigest: null } });
			const absentPass = Array.isArray(absent.driftList) && absent.driftList.length === 1 && /^subjectScopeDigest not recorded in this block \(run a{64}\)$/.test(absent.driftList[0]);
			const equalPass = Array.isArray(equalNulls.driftList) && equalNulls.driftList.length === 0;
			const differentPass = Array.isArray(different.driftList) && different.driftList.length === 1 && different.driftList[0] === `subjectScopeDigest (block ${DIGEST_A}, run ${DIGEST_B})`;
			const unsuppliedPass = typeof unsupplied.error === 'string' && /remodelTableDigest/.test(unsupplied.error);
			return { pass: absentPass && equalPass && differentPass && unsuppliedPass, detail: `absent ${JSON.stringify(absent)}; equal ${JSON.stringify(equalNulls)}; different ${JSON.stringify(different).slice(0, 120)}; unsupplied ${unsuppliedPass}` };
		},
	}),
];

// the twins: each removes exactly the protection its conjunct watches
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'a_scopeFileEditedRefused', twinName: 'replayTakesScopeDigestFromTheBlock', fileName: FRAMEWORK_FILE, find: 'subjectScopeDigest: replayScopeRead.scopeDigest,', replace: 'subjectScopeDigest: block.header.subjectScopeDigest,' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'b_remodelTableEditedRefused', twinName: 'replayTakesRemodelDigestFromTheBlock', fileName: FRAMEWORK_FILE, find: 'remodelTableDigest: replayRemodelRead.remodelTableDigest,', replace: 'remodelTableDigest: block.header.remodelTableDigest,' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'c_partitionFileEditedRefused', twinName: 'replayDoesNotReadThePartitionFile', fileName: FRAMEWORK_FILE, find: 'const replayPartitionRead = readPartitionLabels();', replace: 'const replayPartitionRead = { partitionFilePath: null, labelByObjectName: null };' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'd_partitionShaRestatedRefusedByDeclarationDigest', twinName: 'skipReVerify', fileName: FRAMEWORK_FILE, find: '\t\t\t\t\t\tif (driftList.length) {', replace: '\t\t\t\t\t\tif (false && driftList.length) {' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'e1_scopedBlockReplaysUnchangedInputs', twinName: 'equalDigestsReportedAsDrift', fileName: COMPARISON_FILE, find: '\t\tif (frozenDigest === runDigest) {', replace: '\t\tif (false) {' });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'e2_partitionedBlockReplaysUnchangedInputs', twinName: 'replayPartitionReadRefusesEveryFile', fileName: FRAMEWORK_FILE, find: 'const replayPartitionRead = readPartitionLabels();', replace: "const replayPartitionRead = { error: new Error('twin: the partition file is refused whatever its bytes') };" });
frameworkMutationTwin({ registry: twinRegistry, gateId: GATE_ID, conjunctId: 'f_absentMemberSaysNotRecorded', twinName: 'absentMemberTreatedAsOrdinaryDifference', fileName: COMPARISON_FILE, find: '\t\tif (!Object.prototype.hasOwnProperty.call(frozenHeader, oneEntry.headerName)) {', replace: '\t\tif (false) {' });

const gateDeclarationList = [{ gateId: GATE_ID, title: 'replay compares the scope, remodel table and partition file the block was judged over', conjunctList }];

runGateFamily(
	{ harness, familyName: GATE_ID, gateDeclarationList, twinRegistry, makeSubject: scenarioLib.makeScenario, cloneSubject: scenarioLib.cloneScenario, expectedConjunctCount: 7, expectedTwinCount: 7 },
	() => harness.report(),
);
