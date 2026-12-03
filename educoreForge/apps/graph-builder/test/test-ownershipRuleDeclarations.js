#!/usr/bin/env node
'use strict';

// test-ownershipRuleDeclarations.js — every bundle's ownership declaration (forges/<bundle>/ownershipRuleDeclaration.json,
// guardFixes Build 5b, F-10, D16 "declare and check, change no graph") against what the bundle REALLY forges: each bundle is
// forged in memory through the real forger (vectorize=false; no Docker, no embedding, no spend) and judged by
// lib/forge-framework/ownershipRule.js, the judge the build's forgeCensus row runs over the materialised graph.
//
// PROVES:
//   (a) every bundle directory carries a declaration that loads, except the bundles NAMED in UNDECLARED_BUNDLE_LIST with why
//   (b) every declared bundle's forged graph passes the rule
//   (c) pass 1's planted fault (scratch/faultBuild/F10-plantedFault.patch: every HAS_PROPERTY edge of one PESC release given
//       the next edge's target; counts unchanged) fails, naming a Property whose edge arrives from a Class that is not its
//       parent (R4) and the Properties their parents no longer reach (R2)
//   (d) a harmless reordering of the same release (nodes and edges reversed) passes with the same census
// Cross-standard uses (rider 2, the CTDL family) are written by the family's structural bridges, not by a forge, so a forge
// in memory cannot show them; the gold replay (DEVLOG, Build 5b) is their proof.
//
// Run: node apps/graph-builder/test/test-ownershipRuleDeclarations.js [-verbose] [-quiet]   (about three minutes)

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- every bundle's ownership declaration against its in-memory forge
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 all assertions passed;  1 otherwise (also when the suite never reached its report).
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const path = require('path');
const ownershipRule = require('../../../lib/forge-framework/ownershipRule');
const forgerFactory = require('../apps/forger/forger');

const forger = typeof forgerFactory === 'function' ? forgerFactory() : forgerFactory;
const TREE_ROOT_PATH = path.join(__dirname, '..', '..', '..');
const FORGES_PATH = path.join(TREE_ROOT_PATH, 'forges');
// a bundle without a declaration is named here with the reason, never skipped silently
const UNDECLARED_BUNDLE_LIST = Object.freeze([
	Object.freeze({ bundleName: 'pesc260805', why: 'decision D1 (archive it); the guardFixes lanes do not touch forges/pesc260805/. A build of it fails the ownershipRule check by name until it is declared or archived.' }),
]);
const PLANTED_FAULT_BUNDLE_NAME = 'pesctestscorereport1v1v0';

const suiteState = { reportReached: false, assertionCount: 0 };
process.on('exit', (exitCode) => {
	if (!suiteState.reportReached && exitCode === 0) {
		process.stdout.write(`${moduleName}: FAIL — the suite ended without reaching its report (a dropped callback)\n`);
		process.exitCode = 1;
	}
});
const counted = (label, condition, detail) => {
	suiteState.assertionCount += 1;
	harness.ok(label, condition, detail);
};

// the forger's node properties arrive as one-element lists (the replay shape); the rule reads scalars
const scalarOf = (propertyValue) => (Array.isArray(propertyValue) && propertyValue.length === 1 ? propertyValue[0] : propertyValue);
const graphOf = (nodeEdges) => ({
	nodeList: nodeEdges.nodes.map((oneNode) => ({
		stableId: oneNode.stableId,
		standardName: scalarOf(oneNode.properties._source),
		role: scalarOf(oneNode.properties.role),
		parentId: scalarOf(oneNode.properties.parentId),
		labelList: oneNode.labels,
		standardKey: scalarOf(oneNode.properties.standardKey),
	})),
	edgeList: nodeEdges.edges.map((oneEdge) => ({ edgeType: oneEdge.type, fromStableId: oneEdge.fromRef.id, toStableId: oneEdge.toRef.id })),
});
const judgeGraph = ({ nodeList, edgeList }) => {
	const rootRowList = nodeList.filter((oneNode) => oneNode.role === 'DmeStandardRoot').map((oneNode) => ({ standardName: oneNode.standardName, standardKey: oneNode.standardKey }));
	const declarationLoad = ownershipRule.declarationsFor({ treeRootPath: TREE_ROOT_PATH, rootRowList });
	const census = ownershipRule.ownershipCensusFromGraph({ nodeList, edgeList, containmentEdgeTypeList: ownershipRule.containmentEdgeTypeListOf(declarationLoad.declarationByStandardName) });
	return { census, row: ownershipRule.ownershipRuleRowFor({ ownershipCensus: census, declarationByStandardName: declarationLoad.declarationByStandardName, declarationRefusal: declarationLoad.refusal }) };
};

const bundleNameList = fs.readdirSync(FORGES_PATH).filter((oneName) => fs.existsSync(path.join(FORGES_PATH, oneName, 'parserDescriptor.ini'))).sort();
const undeclaredNameList = UNDECLARED_BUNDLE_LIST.map((oneRow) => oneRow.bundleName);
const declaredBundleNameList = bundleNameList.filter((oneName) => undeclaredNameList.indexOf(oneName) === -1);

harness.section('(a) every bundle declares its ownership shapes, or is named undeclared with why');
const missingList = declaredBundleNameList.filter((oneName) => !fs.existsSync(path.join(FORGES_PATH, oneName, ownershipRule.DECLARATION_FILE_NAME)));
const staleUndeclaredList = UNDECLARED_BUNDLE_LIST.filter((oneRow) => bundleNameList.indexOf(oneRow.bundleName) === -1 || fs.existsSync(path.join(FORGES_PATH, oneRow.bundleName, ownershipRule.DECLARATION_FILE_NAME)));
counted(`${declaredBundleNameList.length} bundle(s) carry ${ownershipRule.DECLARATION_FILE_NAME}`, bundleNameList.length > 0 && missingList.length === 0, `without one: ${missingList.join(', ')}`);
counted('the undeclared list names only bundles that exist and still lack a declaration', staleUndeclaredList.length === 0, `stale rows: ${staleUndeclaredList.map((oneRow) => oneRow.bundleName).join(', ')}`);
UNDECLARED_BUNDLE_LIST.forEach((oneRow) => harness.note(`UNDECLARED ${oneRow.bundleName}: ${oneRow.why}`));

const EXPECTED_ASSERTION_COUNT = 2 + declaredBundleNameList.length + 2;
const runSequence = (stepList, whenDone) => {
	const nextStep = (stepIndex) => (stepIndex >= stepList.length ? whenDone() : stepList[stepIndex](() => nextStep(stepIndex + 1)));
	nextStep(0);
};
const forgedByBundleName = {};

harness.section('(b) every declared bundle, forged in memory, passes the rule');
runSequence(
	declaredBundleNameList.map((bundleName) => (stepDone) =>
		forger.forge({ standard: bundleName, version: 'current', vectorize: false }, (forgeError, forgeReport) => {
			if (forgeError) {
				counted(`${bundleName} forges in memory`, false, String(forgeError).slice(0, 600));
				stepDone();
				return;
			}
			const graph = graphOf(forgeReport.nodeEdges);
			if (bundleName === PLANTED_FAULT_BUNDLE_NAME) {
				forgedByBundleName[bundleName] = graph;
			}
			const { row } = judgeGraph(graph);
			counted(`${bundleName} passes its declaration`, row.verdict === 'pass', `${row.verdict}: ${row.detail}`);
			harness.note(`${bundleName}: ${JSON.stringify(row.measuredByStandard)}`);
			stepDone();
		})),
	() => {
		harness.section(`(c, d) pass 1's planted fault on ${PLANTED_FAULT_BUNDLE_NAME}, and a harmless reordering`);
		const graph = forgedByBundleName[PLANTED_FAULT_BUNDLE_NAME];
		if (!graph) {
			counted(`${PLANTED_FAULT_BUNDLE_NAME} was forged for the fault`, false, 'not forged above');
			counted(`${PLANTED_FAULT_BUNDLE_NAME} reordering`, false, 'not forged above');
		} else {
			const ownershipEdgeList = graph.edgeList.filter((oneEdge) => oneEdge.edgeType === 'HAS_PROPERTY');
			const faultedEdgeList = graph.edgeList.map((oneEdge) => {
				const ownershipIndex = ownershipEdgeList.indexOf(oneEdge);
				return ownershipIndex === -1 ? oneEdge : { ...oneEdge, toStableId: ownershipEdgeList[(ownershipIndex + 1) % ownershipEdgeList.length].toStableId };
			});
			const faulted = judgeGraph({ nodeList: graph.nodeList, edgeList: faultedEdgeList }).row;
			const namesUse = /R4 — \d+ HAS_PROPERTY edge\(s\) from a DmeClass that is not the DmeProperty's parent: a use of DmeClass-HAS_PROPERTY->DmeProperty the declaration does not list shareable \(first: DmeProperty \S+ from \S+\)/.test(faulted.detail);
			const namesLostEdge = /R2 — \d+ DmeProperty node\(s\) are filed under a DmeClass that has no edge to them/.test(faulted.detail);
			counted(`the planted fault (${ownershipEdgeList.length} HAS_PROPERTY edges re-pointed) fails by name`, faulted.verdict === 'fail' && namesUse && namesLostEdge, `${faulted.verdict}: ${faulted.detail}`);
			harness.note(`PLANTED FAULT → ${faulted.verdict}: ${faulted.detail.slice(0, 600)}`);
			const plain = judgeGraph(graph);
			const reordered = judgeGraph({ nodeList: graph.nodeList.slice().reverse(), edgeList: graph.edgeList.slice().reverse() });
			counted('a harmless reordering passes with the same census', reordered.row.verdict === 'pass' && JSON.stringify(reordered.census) === JSON.stringify(plain.census), `${reordered.row.verdict}: ${reordered.row.detail}`);
		}
		harness.equal('every assertion ran (a dropped callback leaves this short)', suiteState.assertionCount, EXPECTED_ASSERTION_COUNT);
		suiteState.reportReached = true;
		harness.report();
	},
);
