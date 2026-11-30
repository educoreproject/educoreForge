#!/usr/bin/env node
'use strict';

// test-sif260928RoundTripEveryNode.js — the SIF 260928 round trip uses every Field, Object and Container exactly once (deep review
// F-10, Build 5a-2). ALL PURE: no Docker, no network, no embedding.
//
// A Field's row statement is keyed by its xpath and an Object's table statement by its path, both set into a Map, so a second node
// with the same content under a new stableId wrote over the first and passed. Containers were never compared: they are declared
// omitted on the source side. Now the graph's Containers must be exactly the paths the pair's own container rule
// (containerPathListOf, the source side's) derives from the graph's row xpaths, which are themselves compared with the TSV.
// This suite forges the bundle in memory, plants each fault in the forged DATA and drives the bundle's own round-trip validator
// over the framework's graph double:
//   control, harmlessReorder .......................... clean
//   sameContentField, sameContentObject, sameContentContainer: a copy under a new stableId: refused, naming it
//   inventedContainer (a path no row implies), deletedContainer: refused, naming the node or the path
//
// Run: node forges/sif260928/test/test-sif260928RoundTripEveryNode.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the SIF 260928 round trip refuses a second node for one place and a Container no row implies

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

const STANDARD_NAME = 'sif260928';
const PLANT_SUFFIX = 'Build5a2Planted';
const EVERY_NODE_REFUSAL_RE = /uses every Field, Object and Container exactly once/;

const forger = require(path.join(__dirname, '..', '..', '..', 'apps', 'graph-builder', 'apps', 'forger', 'forger'));
const { graphDoubleFrom } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();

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
const validatorExport = require(path.join(resolvedBundle.bundleDir, resolvedBundle.roundTripValidatorFileName));
const roundTripValidator = typeof validatorExport === 'function' ? validatorExport() : validatorExport;

const roundTripOf = (forgeResult, callback) => {
	const outputPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sif260928EveryNode-'));
	roundTripValidator.validateWithReader({ reader: graphDoubleFrom({ forgeResult }), snapshotPath: resolvedBundle.snapshotDirPath, outputPath }, (validateError, verdict) => {
		fs.rmSync(outputPath, { recursive: true, force: true });
		callback({ validateError: validateError || '', verdict });
	});
};
const isClean = ({ validateError, verdict }) => validateError === '' && verdict.inventedTotal === 0 && verdict.contentGapTotal === 0;
const outcomeDetailOf = ({ validateError, verdict }) => (validateError ? `refused: ${validateError.slice(0, 300)}` : `invented ${verdict.inventedTotal}, contentGap ${verdict.contentGapTotal}, clean ${verdict.roundTripClean}`);

const firstNodeLabelled = (forged, label) => forged.nodes.find((oneNode) => oneNode.labels.includes(label));
const withCopy = (forged, label, propertyChange) => {
	const modelNode = firstNodeLabelled(forged, label);
	const plantedStableId = `${modelNode.stableId}${PLANT_SUFFIX}`;
	return { namedText: plantedStableId, forgeResult: { ...forged, nodes: forged.nodes.concat([{ ...modelNode, stableId: plantedStableId, properties: { ...modelNode.properties, ...(propertyChange ? propertyChange(modelNode) : {}) } }]) } };
};
const FAULT_LIST = [
	{ faultName: 'sameContentField', plant: (forged) => withCopy(forged, 'Sif260928Field') },
	{ faultName: 'sameContentObject', plant: (forged) => withCopy(forged, 'Sif260928Object') },
	{ faultName: 'sameContentContainer', plant: (forged) => withCopy(forged, 'Sif260928Container') },
	{ faultName: 'inventedContainer', plant: (forged) => withCopy(forged, 'Sif260928Container', (modelNode) => ({ path: `${modelNode.properties.path}${PLANT_SUFFIX}` })) },
	{
		faultName: 'deletedContainer',
		plant: (forged) => {
			const deletedNode = firstNodeLabelled(forged, 'Sif260928Container');
			return { namedText: deletedNode.properties.path, forgeResult: { nodes: forged.nodes.filter((oneNode) => oneNode !== deletedNode), edges: forged.edges.filter((oneEdge) => oneEdge.fromRef.id !== deletedNode.stableId && oneEdge.toRef.id !== deletedNode.stableId) } };
		},
	},
];

require(resolvedBundle.entryPath)({ embedder: null }).forge({ sourcePath: resolvedBundle.defaultSource, owner: 'test', skipEmbedding: true }, (forgeError, forged) => {
	if (forgeError) {
		harness.ok(`${STANDARD_NAME} forges`, false, String(forgeError).slice(0, 400));
		tallyReached = true;
		harness.report();
		return;
	}
	harness.section(`${STANDARD_NAME}: every Field, Object and Container used exactly once, through the bundle's own validator`);
	roundTripOf(forged, (controlOutcome) => {
		harness.ok('control: the untouched bundle round-trips with nothing invented or lost to content', isClean(controlOutcome), outcomeDetailOf(controlOutcome));
		roundTripOf({ ...forged, nodes: forged.nodes.slice().reverse(), edges: forged.edges.slice().reverse() }, (reorderOutcome) => {
			harness.ok('harmlessReorder: nodes and edges reversed still round-trip the same', isClean(reorderOutcome), outcomeDetailOf(reorderOutcome));
			const runFault = (faultIndex) => {
				if (faultIndex >= FAULT_LIST.length) {
					tallyReached = true;
					harness.report();
					return;
				}
				const oneFault = FAULT_LIST[faultIndex];
				const { namedText, forgeResult } = oneFault.plant(forged);
				roundTripOf(forgeResult, (faultOutcome) => {
					harness.match(`${oneFault.faultName}: the round trip refuses`, faultOutcome.validateError, EVERY_NODE_REFUSAL_RE);
					harness.ok(`${oneFault.faultName}: the refusal names '${namedText.slice(0, 80)}'`, faultOutcome.validateError.includes(`'${namedText}'`), outcomeDetailOf(faultOutcome));
					runFault(faultIndex + 1);
				});
			};
			runFault(0);
		});
	});
});
