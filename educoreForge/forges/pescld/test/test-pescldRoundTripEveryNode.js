#!/usr/bin/env node
'use strict';

// test-pescldRoundTripEveryNode.js — the PESC_LD round trip uses every graph node exactly once (deep review F-10, Build 5a-2).
// ALL PURE: no Docker, no network, no embedding.
//
// A picklist value's statement is placed by its NAME under the shape and property its stableId names, and set into a Map, so a
// second value node with the same name (a same-content copy under a new stableId) stated the original's statements and passed. A
// shape is stated only by its HAS_CLASS edge and a picklist only by its values, so one no edge reaches produced nothing. Only the
// first root was read. This suite forges the bundle in memory, plants each fault in the forged DATA and drives the bundle's own
// round-trip validator over the framework's graph double:
//   control, harmlessReorder .................. clean
//   sameContentPicklistValue (with its HAS_VALUE edge), sameContentPicklistValueOrphan (no edge): refused, naming the copy
//   orphanShape, orphanPicklist (renamed, no edges): refused, naming the node
//   secondRoot ................................ refused, naming it
//
// Run: node forges/pescld/test/test-pescldRoundTripEveryNode.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the PESC_LD round trip refuses a second node for one place, a silent node and a second root

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

EXIT STATUS
     0 every assertion passes and the tally was reached;  1 otherwise (a dropped callback is a failure, not a pass).
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');

const STANDARD_NAME = 'pescld';
const PLANT_SUFFIX = 'Build5a2Planted';
const EVERY_NODE_REFUSAL_RE = /uses every graph node exactly once/;

const forger = require(path.join(__dirname, '..', '..', '..', 'apps', 'graph-builder', 'apps', 'forger', 'forger'));
const { graphDoubleFrom } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();
const roundTripValidator = require(path.join(__dirname, '..', 'roundTripValidator'));

// a dropped callback must fail the suite, never exit 0 unseen (COMMON §4: "a suite must report")
let tallyReached = false;
process.on('exit', (exitCode) => {
	if (!tallyReached && exitCode === 0) {
		process.stdout.write(`${moduleName}: FAILED — the suite ended without reaching its tally (a callback never fired)\n`);
		process.exitCode = 1;
	}
});

const resolvedBundle = forger.resolveBundle({ standard: STANDARD_NAME });
if (resolvedBundle.error) {
	throw new Error(`${moduleName} REFUSED: ${resolvedBundle.error}`);
}

const roundTripOf = (forgeResult, callback) => {
	const outputPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pescldEveryNode-'));
	roundTripValidator.validateWithReader({ reader: graphDoubleFrom({ forgeResult }), snapshotPath: resolvedBundle.snapshotDirPath, outputPath }, (validateError, verdict) => {
		fs.rmSync(outputPath, { recursive: true, force: true });
		callback({ validateError: validateError || '', verdict });
	});
};
const isClean = ({ validateError, verdict }) => validateError === '' && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.contentGapTotal === 0;
const outcomeDetailOf = ({ validateError, verdict }) => (validateError ? `refused: ${validateError.slice(0, 300)}` : `invented ${verdict.inventedTotal}, contentGap ${verdict.contentGapTotal}, clean ${verdict.roundTripClean}`);

// plantedCopyOf — a copy of the first node of the role under plantedStableId; withIncomingEdges copies the edges into it
const plantedCopyOf = (forged, { role, plantedStableIdOf, propertyChange, withIncomingEdges }) => {
	const modelNode = forged.nodes.find((oneNode) => oneNode.properties.role === role);
	const plantedStableId = plantedStableIdOf(modelNode.stableId);
	const copiedEdgeList = withIncomingEdges !== true ? [] : forged.edges.filter((oneEdge) => oneEdge.toRef.id === modelNode.stableId).map((oneEdge) => ({ ...oneEdge, toRef: { ...oneEdge.toRef, id: plantedStableId }, properties: { ...oneEdge.properties } }));
	return { plantedStableId, forgeResult: { ...forged, nodes: forged.nodes.concat([{ ...modelNode, stableId: plantedStableId, properties: { ...modelNode.properties, ...(propertyChange || {}) } }]), edges: forged.edges.concat(copiedEdgeList) } };
};
const FAULT_LIST = [
	// the value's stableId segment differs, its name and its place (shape, property) do not
	{ faultName: 'sameContentPicklistValue', role: 'DmeOptionValue', plantedStableIdOf: (modelStableId) => `${modelStableId}${PLANT_SUFFIX}`, withIncomingEdges: true },
	{ faultName: 'sameContentPicklistValueOrphan', role: 'DmeOptionValue', plantedStableIdOf: (modelStableId) => `${modelStableId}${PLANT_SUFFIX}` },
	{ faultName: 'orphanShape', role: 'DmeClass', plantedStableIdOf: (modelStableId) => `${modelStableId}${PLANT_SUFFIX}`, propertyChange: { crossRefs: '[]' } },
	{ faultName: 'orphanPicklist', role: 'DmeOptionSet', plantedStableIdOf: (modelStableId) => modelStableId.replace(/\/([^/]+)$/, `/$1${PLANT_SUFFIX}`), propertyChange: { crossRefs: '[]' } },
	{ faultName: 'secondRoot', role: 'DmeStandardRoot', plantedStableIdOf: (modelStableId) => `${modelStableId}${PLANT_SUFFIX}` },
];

require(resolvedBundle.entryPath)({ embedder: null }).forge({ sourcePath: resolvedBundle.defaultSource, owner: 'test', skipEmbedding: true }, (forgeError, forged) => {
	if (forgeError) {
		harness.ok(`${STANDARD_NAME} forges`, false, String(forgeError).slice(0, 400));
		tallyReached = true;
		harness.report();
		return;
	}
	harness.section(`${STANDARD_NAME}: every node used exactly once, through the bundle's own validator`);
	roundTripOf(forged, (controlOutcome) => {
		harness.ok('control: the untouched bundle round-trips clean', isClean(controlOutcome), outcomeDetailOf(controlOutcome));
		roundTripOf({ ...forged, nodes: forged.nodes.slice().reverse(), edges: forged.edges.slice().reverse() }, (reorderOutcome) => {
			harness.ok('harmlessReorder: nodes and edges reversed still round-trip clean', isClean(reorderOutcome), outcomeDetailOf(reorderOutcome));
			const runFault = (faultIndex) => {
				if (faultIndex >= FAULT_LIST.length) {
					tallyReached = true;
					harness.report();
					return;
				}
				const oneFault = FAULT_LIST[faultIndex];
				const { plantedStableId, forgeResult } = plantedCopyOf(forged, oneFault);
				roundTripOf(forgeResult, (faultOutcome) => {
					harness.match(`${oneFault.faultName}: the round trip refuses`, faultOutcome.validateError, EVERY_NODE_REFUSAL_RE);
					harness.ok(`${oneFault.faultName}: the refusal names the planted node`, faultOutcome.validateError.includes(`'${plantedStableId}'`), outcomeDetailOf(faultOutcome));
					runFault(faultIndex + 1);
				});
			};
			runFault(0);
		});
	});
});
