#!/usr/bin/env node
'use strict';

// test-pescldRoundTripUnreadProperty.js — the PESC_LD round trip refuses a node property it does not read (deep review
// register row R22-B-P3; fixPlan BUILD-5a step 4). ALL PURE: no Docker, no network, no embedding.
//
// The graph side emits one statement per (node, listed property). Before Build 5a a property outside a role's reading list
// produced no statement and nothing faulted, so a property the CSVs never state, written onto a shape, row or picklist value,
// left the verdict at invented 0. This suite forges the bundle in memory, plants such a property in the forged DATA, and
// drives the bundle's own round-trip validator over the framework's graph double:
//   control ................ untouched                                → clean
//   harmlessReorder ........ nodes and edges reversed                 → clean
//   vectorized ............. every shape, row, picklist and value stamped as the embed pass and replay leave a vectorized
//                            graph (embeddingModelVersion, embeddingRef) → clean (the gold carries these; OP-1 found it)
//   unreadOnShape .......... 'inventedNote' on a DmeClass (shape)     → refused, naming the node and the property
//   unreadOnRow ............ the same on a DmeProperty (TAP row)      → refused
//   unreadOnPicklistValue .. the same on a DmeOptionValue            → refused
//   unreadOnPicklist ....... the same on a DmeOptionSet              → refused
//   vector-field pin ....... the pair's VECTOR_FIELD_PROPERTY_NAME_LIST equals the fields the real embed pass stamps, plus the
//                            block's embeddingRef: a new stamp field turns this red until the pair accounts for it
//   strayTermCurie ......... a picklist value whose termCurie, a declared copy of its name, differs from it → refused
//   crossRefOnShape ........ a cross-reference planted on a shape (crossRefs is now read on every role) → invented
//
// Run: node forges/pescld/test/test-pescldRoundTripUnreadProperty.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the PESC_LD round trip refuses a node property outside its reading lists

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
const PLANTED_PROPERTY_NAME = 'inventedNote';
const PLANTED_PROPERTY_TEXT = 'a note no PESC_LD CSV states (Build 5a fixture)';
const UNREAD_PROPERTY_REFUSAL_RE = /carries a property the round trip does not read/;

const forger = require(path.join(__dirname, '..', '..', '..', 'apps', 'graph-builder', 'apps', 'forger', 'forger'));
const { graphDoubleFrom } = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();
const roundTripValidator = require(path.join(__dirname, '..', 'roundTripValidator'));
const { VECTOR_FIELD_PROPERTY_NAME_LIST } = require(path.join(__dirname, '..', 'lib', 'pescldRoundTripPair'));
const embedPassFactory = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'embedPass'));
// the one vector field a stored block row carries that the embed pass does not stamp (lib/replay/replay-block.js)
const BLOCK_ONLY_VECTOR_FIELD_NAME = 'embeddingRef';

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
	const outputPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pescldUnreadProperty-'));
	roundTripValidator.validateWithReader({ reader: graphDoubleFrom({ forgeResult }), snapshotPath: resolvedBundle.snapshotDirPath, outputPath }, (validateError, verdict) => callback({ validateError: validateError || '', verdict }));
};
const isClean = ({ validateError, verdict }) => validateError === '' && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.contentGapTotal === 0;
const outcomeDetailOf = ({ validateError, verdict }) => (validateError ? `refused: ${validateError.slice(0, 400)}` : `invented ${verdict.inventedTotal}, contentGap ${verdict.contentGapTotal}, clean ${verdict.roundTripClean}`);

// one node of the role gets one property no CSV states; everything else untouched
const withPlantedProperty = (forged, role) => {
	const targetNode = forged.nodes.find((oneNode) => oneNode.properties.role === role);
	return {
		plantedStableId: targetNode.stableId,
		faultedForgeResult: { ...forged, nodes: forged.nodes.map((oneNode) => (oneNode === targetNode ? { ...oneNode, properties: { ...oneNode.properties, [PLANTED_PROPERTY_NAME]: PLANTED_PROPERTY_TEXT } } : oneNode)) },
	};
};
const FAULT_ROLE_BY_NAME = Object.freeze({
	unreadOnShape: 'DmeClass',
	unreadOnRow: 'DmeProperty',
	unreadOnPicklistValue: 'DmeOptionValue',
	unreadOnPicklist: 'DmeOptionSet',
});

// the fields the REAL embed pass adds to a node's properties, observed with a stub embedder (no spend)
const observeEmbedPassStampedFieldNames = (callback) => {
	const probeNode = { stableId: 'pin:probe', role: 'DmeClass', properties: { role: 'DmeClass', searchText: 'pin probe' } };
	const propertyNamesBefore = Object.keys(probeNode.properties);
	const stubEmbedder = { embedTexts: ({ texts }, embedCallback) => embedCallback('', { vectors: texts.map(() => new Float32Array([0.5, 0.25])), embeddingModelVersion: 'stub-model' }) };
	embedPassFactory({ embedder: stubEmbedder, xLog: process.global.xLog }).embedNodes({ nodes: [probeNode], nonEmbeddableRoleList: [] }, (embedError) => {
		callback(embedError || '', Object.keys(probeNode.properties).filter((propertyName) => propertyNamesBefore.indexOf(propertyName) === -1).sort());
	});
};

const runPinSection = () => {
	harness.section(`${STANDARD_NAME}: the pair's vector-field list is pinned to what the embed pass stamps`);
	observeEmbedPassStampedFieldNames((observeError, stampedFieldNameList) => {
		harness.ok('the embed pass ran over the probe node', observeError === '' && stampedFieldNameList.length > 0, observeError || 'it stamped nothing');
		harness.equal('VECTOR_FIELD_PROPERTY_NAME_LIST = the embed pass\'s stamped fields + embeddingRef', JSON.stringify(VECTOR_FIELD_PROPERTY_NAME_LIST.slice().sort()), JSON.stringify(stampedFieldNameList.concat([BLOCK_ONLY_VECTOR_FIELD_NAME]).sort()));
		runRoundTripSection();
	});
};

const runRoundTripSection = () => {
	harness.section(`${STANDARD_NAME}: a property outside the reading lists, planted in the forged data, through the bundle's own validator`);
	require(resolvedBundle.entryPath)({ embedder: null }).forge({ sourcePath: resolvedBundle.defaultSource, owner: 'test', skipEmbedding: true }, (forgeError, forged) => {
		if (forgeError) {
			harness.ok(`${STANDARD_NAME} forges`, false, String(forgeError).slice(0, 400));
			tallyReached = true;
			harness.report();
			return;
		}
		roundTripOf(forged, (controlOutcome) => {
			harness.ok('control: the untouched bundle round-trips clean', isClean(controlOutcome), outcomeDetailOf(controlOutcome));
			roundTripOf({ ...forged, nodes: forged.nodes.slice().reverse(), edges: forged.edges.slice().reverse() }, (reorderOutcome) => {
				harness.ok('harmlessReorder: nodes and edges reversed still round-trip clean', isClean(reorderOutcome), outcomeDetailOf(reorderOutcome));
				const vectorizedForgeResult = { ...forged, nodes: forged.nodes.map((oneNode) => (Object.values(FAULT_ROLE_BY_NAME).indexOf(oneNode.properties.role) === -1 ? oneNode : { ...oneNode, properties: { ...oneNode.properties, embeddingModelVersion: 'voyage-4-large', embeddingRef: 'fixture-vector-ref' } })) };
				roundTripOf(vectorizedForgeResult, (vectorizedOutcome) => {
				harness.ok('vectorized: the embed pass\'s stamps on every shape, row, picklist and value still round-trip clean', isClean(vectorizedOutcome), outcomeDetailOf(vectorizedOutcome));
				const faultNameList = Object.keys(FAULT_ROLE_BY_NAME);
				const runNextFault = (faultIndex) => {
					if (faultIndex >= faultNameList.length) {
						runCopyAndCrossRefFaults();
						return;
					}
					const faultName = faultNameList[faultIndex];
					const { plantedStableId, faultedForgeResult } = withPlantedProperty(forged, FAULT_ROLE_BY_NAME[faultName]);
					roundTripOf(faultedForgeResult, (faultOutcome) => {
						harness.rejects(`${faultName} (${FAULT_ROLE_BY_NAME[faultName]}): the round trip refuses`, faultOutcome.validateError ? [faultOutcome.validateError] : [], UNREAD_PROPERTY_REFUSAL_RE);
						harness.ok(`${faultName}:   and names the node and the property`, faultOutcome.validateError.indexOf(`'${plantedStableId}'`) !== -1 && faultOutcome.validateError.indexOf(`'${PLANTED_PROPERTY_NAME}'`) !== -1, outcomeDetailOf(faultOutcome));
						runNextFault(faultIndex + 1);
					});
				};
				const runCopyAndCrossRefFaults = () => {
					const optionValueNode = forged.nodes.find((oneNode) => oneNode.properties.role === 'DmeOptionValue' && oneNode.properties.termCurie !== undefined);
					const strayCuriePlanted = { ...forged, nodes: forged.nodes.map((oneNode) => (oneNode === optionValueNode ? { ...oneNode, properties: { ...oneNode.properties, termCurie: `${oneNode.properties.termCurie}Stray` } } : oneNode)) };
					roundTripOf(strayCuriePlanted, (strayOutcome) => {
						harness.rejects('strayTermCurie: a termCurie that differs from its name is refused', strayOutcome.validateError ? [strayOutcome.validateError] : [], new RegExp(`'${optionValueNode.stableId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}' \\(DmeOptionValue\\) carries 'termCurie'`));
						const shapeNode = forged.nodes.find((oneNode) => oneNode.properties.role === 'DmeClass');
						const crossRefPlanted = { ...forged, nodes: forged.nodes.map((oneNode) => (oneNode === shapeNode ? { ...oneNode, properties: { ...oneNode.properties, crossRefs: JSON.stringify([{ system: 'ceds', id: 'C999999', raw: 'ceds:C999999', locator: 'plantedByBuild5a' }]) } } : oneNode)) };
						roundTripOf(crossRefPlanted, (crossRefOutcome) => {
							harness.ok('crossRefOnShape: a planted cross-reference on a shape is an invented statement', crossRefOutcome.validateError === '' && crossRefOutcome.verdict.inventedTotal === 1 && crossRefOutcome.verdict.roundTripClean === false, outcomeDetailOf(crossRefOutcome));
							tallyReached = true;
							harness.report();
						});
					});
				};
				runNextFault(0);
				});
			});
		});
	});
};

runPinSection();
