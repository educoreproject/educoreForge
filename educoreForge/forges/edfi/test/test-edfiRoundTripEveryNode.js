#!/usr/bin/env node
'use strict';

// test-edfiRoundTripEveryNode.js — the Ed-Fi round trip uses every graph node exactly once (deep review F-10, Build 5a-2).
// ALL PURE: no Docker, no network, no embedding. Needs the git-ignored snapshot 04 bytes (forges/edfi/assets/standardSourceData/04).
//
// The graph side turns each node row into statements about a subject built from the row's content (`edfi://<type>/<name>`, a
// property under its owner, a value under its parent), and assembleStatementMap keeps the first copy of a statement and only
// counts the rest (lib/roundTripMetaEdCanonical.js), so a second node with the same content made the same statements and passed.
// Only the first DmeStandardRoot was read; a second was dropped without a word.
//
// This suite forges snapshot 04 in memory, plants each fault in the forged DATA, and drives the bundle's own round-trip validator
// over its own graph double (lib/roundTripGraphDouble.js):
//   control, harmlessReorder ................................. clean
//   sameContent<role> (DmeClass, DmeOptionSet, DmeSupport,
//     DmeProperty, DmeOptionValue) ............................ a copy with only the stableId changed: refused, naming both nodes
//   secondRoot ............................................... a second DmeStandardRoot: refused, naming it
//
// Run: node forges/edfi/test/test-edfiRoundTripEveryNode.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the Ed-Fi round trip refuses a second node for one subject and a second root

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

const STANDARD_NAME = 'edfi';
const PLANT_SUFFIX = 'Build5a2Planted';
const EVERY_NODE_REFUSAL_RE = /uses every graph node exactly once/;
const SAME_CONTENT_ROLE_LIST = ['DmeClass', 'DmeOptionSet', 'DmeSupport', 'DmeProperty', 'DmeOptionValue'];

const forger = require(path.join(__dirname, '..', '..', '..', 'apps', 'graph-builder', 'apps', 'forger', 'forger'));
const roundTripGraphDouble = require(path.join(__dirname, '..', 'lib', 'roundTripGraphDouble'))();
const roundTripValidator = require(path.join(__dirname, '..', 'roundTripValidator'))();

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
	const outputPath = fs.mkdtempSync(path.join(os.tmpdir(), 'edfiEveryNode-'));
	roundTripValidator.validateWithReader({ reader: roundTripGraphDouble.makeGraphDouble({ forgeResult }), snapshotPath: resolvedBundle.snapshotDirPath, outputPath }, (validateError, verdict) => {
		fs.rmSync(outputPath, { recursive: true, force: true });
		callback({ validateError: validateError || '', verdict });
	});
};
const isClean = ({ validateError, verdict }) => validateError === '' && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.contentGapTotal === 0;
const outcomeDetailOf = ({ validateError, verdict }) => (validateError ? `refused: ${validateError.slice(0, 300)}` : `invented ${verdict.inventedTotal}, contentGap ${verdict.contentGapTotal}, clean ${verdict.roundTripClean}`);

// a copy of the first node of the role with only its stableId changed (the node's own and the stableId property)
const withSameContentCopy = (forged, role) => {
	const modelNode = forged.nodes.find((oneNode) => oneNode.role === role);
	if (!modelNode) {
		return { plantedStableId: '', forgeResult: forged };
	}
	const plantedStableId = `${modelNode.stableId}${PLANT_SUFFIX}`;
	const plantedNode = { ...modelNode, stableId: plantedStableId, properties: { ...modelNode.properties, stableId: plantedStableId } };
	return { plantedStableId, forgeResult: { ...forged, nodes: forged.nodes.concat([plantedNode]) } };
};

const FAULT_LIST = [
	...SAME_CONTENT_ROLE_LIST.map((oneRole) => ({ faultName: `sameContent${oneRole}`, plant: (forged) => withSameContentCopy(forged, oneRole) })),
	{ faultName: 'secondRoot', plant: (forged) => withSameContentCopy(forged, 'DmeStandardRoot') },
];

const bundle = require(resolvedBundle.entryPath)({ embedder: null });
bundle.forge({ sourcePath: resolvedBundle.defaultSource, owner: 'test', skipEmbedding: true }, (forgeError, forged) => {
	if (forgeError) {
		harness.ok('the Ed-Fi bundle forges in memory', false, String(forgeError).slice(0, 300));
		tallyReached = true;
		harness.report();
		return;
	}
	harness.section('the Ed-Fi roundTripValidator over its own graph double');
	roundTripOf(forged, (controlOutcome) => {
		harness.ok('control: the round trip is clean', isClean(controlOutcome), outcomeDetailOf(controlOutcome));
		const reordered = { ...forged, nodes: forged.nodes.slice().reverse(), edges: forged.edges.slice().reverse() };
		roundTripOf(reordered, (reorderOutcome) => {
			harness.ok('harmlessReorder (nodes and edges reversed): the round trip is clean', isClean(reorderOutcome), outcomeDetailOf(reorderOutcome));
			const runFault = (faultIndex) => {
				if (faultIndex >= FAULT_LIST.length) {
					tallyReached = true;
					harness.report();
					return;
				}
				const { faultName, plant } = FAULT_LIST[faultIndex];
				const { plantedStableId, forgeResult } = plant(forged);
				harness.ok(`${faultName}: the forged graph holds a node to copy`, plantedStableId !== '', 'none forged');
				roundTripOf(forgeResult, (faultOutcome) => {
					harness.match(`${faultName}: the round trip refuses`, faultOutcome.validateError, EVERY_NODE_REFUSAL_RE);
					harness.ok(`${faultName}: the refusal names the planted node`, plantedStableId !== '' && faultOutcome.validateError.includes(plantedStableId), outcomeDetailOf(faultOutcome));
					runFault(faultIndex + 1);
				});
			};
			runFault(0);
		});
	});
});
