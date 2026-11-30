#!/usr/bin/env node
'use strict';

// test-roundTripEveryNode.js — the PESC release round trip uses every source-kind node EXACTLY ONCE (deep review F-10,
// the invented-node part; register row R20-BUG-3; fixPlan BUILD-5a). ALL PURE: no Docker, no network, no embedding.
//
// The emitter regenerates each .xsd file by walking each type's stored content model and looking up "the element at this
// sequence position" among the owner's children. Before Build 5a a node the walk never asked for was never emitted, so
// never compared: a Property the source does not declare passed the round trip clean (pass2/T5-gateFamilies.md §2).
// This suite forges one release in memory, plants faults in the forged DATA (never in the forge), and drives the bundle's
// own round-trip validator over the graph double:
//   control ............................ untouched                                          → clean
//   harmlessReorder .................... nodes and edges reversed                           → clean
//   inventNode ......................... one Element the source does not declare, a copy of → refused, naming it
//                                        an existing one under a new name, same position
//   inventNodeNewPosition .............. the same at a position no declared element has     → refused, naming it
//   duplicateNode ...................... an existing Element listed twice in the graph      → refused, naming it
//   particleListedTwice ................ a content model naming one element twice            → refused: consumed twice
// Then every PESC release bundle's untouched forge result must stay clean under the check (BUILD-5a step 3, in memory).
//
// Run: node lib/pesc-release-forge/test/test-roundTripEveryNode.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the PESC release round trip refuses a source-kind node it did not emit exactly once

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

const FORGES_DIR_PATH = path.join(__dirname, '..', '..', '..', 'forges');
const SNAPSHOTS_DIR_NAME = path.join('assets', 'standardSourceData');
// a PESC release bundle is a bundle that carries the release kit's frozen census (scaffoldReleaseBundle.js writes it)
const RELEASE_CENSUS_RELATIVE_PATH = path.join('lib', 'releaseCensus.json');
const FAULT_SUBJECT_STANDARD_NAME = 'pesctestscorereport1v1v0';
// the element T5 planted its fault beside: the first declared element of PersonType
const FAULT_SUBJECT_ELEMENT_STABLE_ID = 'pesctestscorereport1v1v0:type/urn:org:pesc:sector:AcademicRecord:v1.11.0#PersonType/el/1:SchoolAssignedPersonID';
const INVENTED_NAME_SUFFIX = 'Build5aInvented';
const EXPECTED_RELEASE_BUNDLE_COUNT = 8;
const UNCONSUMED_REFUSAL_RE = /never emitted/;
const CONSUMED_TWICE_REFUSAL_RE = /emitted more than once/;

const { makeRoundTripValidator } = require(path.join(__dirname, '..', 'roundTripValidatorFor'));
const { graphDoubleFrom } = require(path.join(__dirname, '..', '..', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();

// a dropped callback must fail the suite, never exit 0 unseen (COMMON §4: "a suite must report")
let tallyReached = false;
process.on('exit', (exitCode) => {
	if (!tallyReached && exitCode === 0) {
		process.stdout.write(`${moduleName}: FAILED — the suite ended without reaching its tally (a callback never fired)\n`);
		process.exitCode = 1;
	}
});

const releaseBundleNameList = fs
	.readdirSync(FORGES_DIR_PATH)
	.filter((oneName) => fs.existsSync(path.join(FORGES_DIR_PATH, oneName, RELEASE_CENSUS_RELATIVE_PATH)))
	.sort();

const snapshotDirPathOf = (bundleDirPath) => {
	const snapshotNameList = fs.readdirSync(path.join(bundleDirPath, SNAPSHOTS_DIR_NAME)).filter((oneName) => fs.statSync(path.join(bundleDirPath, SNAPSHOTS_DIR_NAME, oneName)).isDirectory());
	if (snapshotNameList.length !== 1) {
		throw new Error(`${moduleName} REFUSED: ${bundleDirPath} holds ${snapshotNameList.length} snapshots (${snapshotNameList.join(', ')}); this suite forges a bundle with exactly one`);
	}
	return path.join(bundleDirPath, SNAPSHOTS_DIR_NAME, snapshotNameList[0]);
};

const verifiedFileListOf = (snapshotDirPath) =>
	fs
		.readFileSync(path.join(snapshotDirPath, 'SHA256SUMS'), 'utf8')
		.split('\n')
		.filter((oneLine) => oneLine.trim() !== '')
		.map((oneLine) => oneLine.replace(/^[0-9a-f]{64}\s+\*?/, ''));

const forgeBundle = (bundleName, callback) => {
	const bundleDirPath = path.join(FORGES_DIR_PATH, bundleName);
	const descriptorText = fs.readFileSync(path.join(bundleDirPath, 'parserDescriptor.ini'), 'utf8');
	const entryModuleMatch = descriptorText.match(/^entryModule=(.+)$/m);
	if (entryModuleMatch === null) {
		callback(`${bundleName}: parserDescriptor.ini names no entryModule`);
		return;
	}
	const bundle = require(path.join(bundleDirPath, entryModuleMatch[1].trim()))({ embedder: null });
	const snapshotDirPath = snapshotDirPathOf(bundleDirPath);
	bundle.forge({ sourcePath: snapshotDirPath, owner: 'test', skipEmbedding: true }, (forgeError, forged) => {
		if (forgeError) {
			callback(`${bundleName}: forge failed: ${String(forgeError).slice(0, 400)}`);
			return;
		}
		const forgeDeclarationModule = require(path.join(bundleDirPath, 'lib', 'declaration'));
		callback('', { forged, snapshotDirPath, forgeDeclaration: forgeDeclarationModule.forgeDeclaration || forgeDeclarationModule });
	});
};

// the bundle's own validator over a double of (possibly faulted) forge output: { validateError, verdict }
const roundTripOf = ({ forgeDeclaration, snapshotDirPath, faultedForgeResult }, callback) => {
	const outputPath = fs.mkdtempSync(path.join(os.tmpdir(), 'roundTripEveryNode-'));
	makeRoundTripValidator({ forgeDeclaration }).validateWithReader(
		{ reader: graphDoubleFrom({ forgeResult: faultedForgeResult }), snapshotPath: snapshotDirPath, verifiedFileList: verifiedFileListOf(snapshotDirPath), outputPath },
		(validateError, verdict) => callback({ validateError: validateError || '', verdict }),
	);
};

const cleanDetailOf = ({ validateError, verdict }) => (validateError ? `refused: ${validateError.slice(0, 400)}` : `invented ${verdict.inventedTotal}, contentGap ${verdict.contentGapTotal}, clean ${verdict.roundTripClean}`);
const isClean = ({ validateError, verdict }) => validateError === '' && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.contentGapTotal === 0;

// ---- THE FAULTS, planted in the forged DATA (a forge result: nodes with labels, edges with fromRef/toRef)
const edgesTouching = (forged, stableId) => forged.edges.filter((oneEdge) => oneEdge.fromRef.id === stableId || oneEdge.toRef.id === stableId);
const inventedCopyOf = ({ forged, modelStableId, positionOf }) => {
	const modelNode = forged.nodes.find((oneNode) => oneNode.stableId === modelStableId);
	const inventedName = `${modelNode.properties.name}${INVENTED_NAME_SUFFIX}`;
	const sequencePosition = positionOf(modelNode);
	const inventedStableId = `${modelNode.properties.parentId}/el/${sequencePosition}:${inventedName}`;
	const inventedNode = { ...modelNode, stableId: inventedStableId, properties: { ...modelNode.properties, name: inventedName, sequencePosition } };
	// its ownership and type edges, as the forge would mint them (the text and occurrence nodes are derived structure)
	const inventedEdgeList = edgesTouching(forged, modelStableId)
		.filter((oneEdge) => oneEdge.type === 'HAS_PROPERTY' || oneEdge.type === 'REFERENCES_TYPE')
		.map((oneEdge) => ({ ...oneEdge, fromRef: oneEdge.fromRef.id === modelStableId ? { ...oneEdge.fromRef, id: inventedStableId } : oneEdge.fromRef, toRef: oneEdge.toRef.id === modelStableId ? { ...oneEdge.toRef, id: inventedStableId } : oneEdge.toRef }));
	return { faultedForgeResult: { ...forged, nodes: forged.nodes.concat([inventedNode]), edges: forged.edges.concat(inventedEdgeList) }, plantedStableId: inventedStableId };
};

const FAULT_BY_NAME = Object.freeze({
	inventNode: (forged) => inventedCopyOf({ forged, modelStableId: FAULT_SUBJECT_ELEMENT_STABLE_ID, positionOf: (modelNode) => modelNode.properties.sequencePosition }),
	inventNodeNewPosition: (forged) =>
		inventedCopyOf({
			forged,
			modelStableId: FAULT_SUBJECT_ELEMENT_STABLE_ID,
			positionOf: (modelNode) => forged.nodes.filter((oneNode) => oneNode.properties.parentId === modelNode.properties.parentId && typeof oneNode.properties.sequencePosition === 'number').reduce((highestSoFar, oneNode) => Math.max(highestSoFar, oneNode.properties.sequencePosition), 0) + 1,
		}),
	duplicateNode: (forged) => {
		const modelNode = forged.nodes.find((oneNode) => oneNode.stableId === FAULT_SUBJECT_ELEMENT_STABLE_ID);
		return { faultedForgeResult: { ...forged, nodes: forged.nodes.concat([{ ...modelNode, properties: { ...modelNode.properties } }]) }, plantedStableId: FAULT_SUBJECT_ELEMENT_STABLE_ID };
	},
	particleListedTwice: (forged) => {
		const modelNode = forged.nodes.find((oneNode) => oneNode.stableId === FAULT_SUBJECT_ELEMENT_STABLE_ID);
		const ownerNode = forged.nodes.find((oneNode) => oneNode.stableId === modelNode.properties.parentId);
		const shape = JSON.parse(ownerNode.properties.contentModelShape);
		const particleIndex = shape.particles.findIndex((oneParticle) => oneParticle.element === modelNode.properties.sequencePosition);
		const doubledShape = { ...shape, particles: shape.particles.slice(0, particleIndex + 1).concat([shape.particles[particleIndex]], shape.particles.slice(particleIndex + 1)) };
		const doubledOwner = { ...ownerNode, properties: { ...ownerNode.properties, contentModelShape: JSON.stringify(doubledShape) } };
		return { faultedForgeResult: { ...forged, nodes: forged.nodes.map((oneNode) => (oneNode === ownerNode ? doubledOwner : oneNode)) }, plantedStableId: FAULT_SUBJECT_ELEMENT_STABLE_ID };
	},
});
const REFUSAL_RE_BY_FAULT_NAME = Object.freeze({
	inventNode: UNCONSUMED_REFUSAL_RE,
	inventNodeNewPosition: UNCONSUMED_REFUSAL_RE,
	duplicateNode: UNCONSUMED_REFUSAL_RE,
	particleListedTwice: CONSUMED_TWICE_REFUSAL_RE,
});

const runFaultSubject = (callback) => {
	harness.section(`${FAULT_SUBJECT_STANDARD_NAME}: planted faults in the forged data, through the bundle's own round-trip validator`);
	forgeBundle(FAULT_SUBJECT_STANDARD_NAME, (forgeError, subject) => {
		if (forgeError) {
			harness.ok(`${FAULT_SUBJECT_STANDARD_NAME} forges`, false, forgeError);
			callback();
			return;
		}
		const { forged, snapshotDirPath, forgeDeclaration } = subject;
		harness.ok(`the fault's model element ${FAULT_SUBJECT_ELEMENT_STABLE_ID} is in the forge result`, forged.nodes.some((oneNode) => oneNode.stableId === FAULT_SUBJECT_ELEMENT_STABLE_ID), 'the fixture names an element the forge no longer emits');
		const reversedForgeResult = { ...forged, nodes: forged.nodes.slice().reverse(), edges: forged.edges.slice().reverse() };
		roundTripOf({ forgeDeclaration, snapshotDirPath, faultedForgeResult: forged }, (controlOutcome) => {
			harness.ok('control: the untouched release round-trips clean', isClean(controlOutcome), cleanDetailOf(controlOutcome));
			roundTripOf({ forgeDeclaration, snapshotDirPath, faultedForgeResult: reversedForgeResult }, (reorderOutcome) => {
				harness.ok('harmlessReorder: nodes and edges reversed still round-trip clean', isClean(reorderOutcome), cleanDetailOf(reorderOutcome));
				const faultNameList = Object.keys(FAULT_BY_NAME);
				const runNextFault = (faultIndex) => {
					if (faultIndex >= faultNameList.length) {
						callback();
						return;
					}
					const faultName = faultNameList[faultIndex];
					const { faultedForgeResult, plantedStableId } = FAULT_BY_NAME[faultName](forged);
					roundTripOf({ forgeDeclaration, snapshotDirPath, faultedForgeResult }, (faultOutcome) => {
						harness.rejects(`${faultName}: the round trip refuses`, faultOutcome.validateError ? [faultOutcome.validateError] : [], REFUSAL_RE_BY_FAULT_NAME[faultName]);
						harness.ok(`${faultName}:   and the refusal names the planted node ${plantedStableId.slice(-60)}`, faultOutcome.validateError.indexOf(`'${plantedStableId}'`) !== -1, cleanDetailOf(faultOutcome));
						runNextFault(faultIndex + 1);
					});
				};
				runNextFault(0);
			});
		});
	});
};

const runEveryReleaseUntouched = (callback) => {
	harness.section('every PESC release bundle, untouched: the exactly-once check holds and the round trip stays clean');
	harness.equal(`PESC release bundles found (those carrying ${RELEASE_CENSUS_RELATIVE_PATH})`, releaseBundleNameList.length, EXPECTED_RELEASE_BUNDLE_COUNT);
	const runNextBundle = (bundleIndex) => {
		if (bundleIndex >= releaseBundleNameList.length) {
			callback();
			return;
		}
		const bundleName = releaseBundleNameList[bundleIndex];
		forgeBundle(bundleName, (forgeError, subject) => {
			if (forgeError) {
				harness.ok(`${bundleName} forges`, false, forgeError);
				runNextBundle(bundleIndex + 1);
				return;
			}
			roundTripOf({ forgeDeclaration: subject.forgeDeclaration, snapshotDirPath: subject.snapshotDirPath, faultedForgeResult: subject.forged }, (outcome) => {
				harness.ok(`${bundleName}: clean (${subject.forged.nodes.length} nodes)`, isClean(outcome), cleanDetailOf(outcome));
				runNextBundle(bundleIndex + 1);
			});
		});
	};
	runNextBundle(0);
};

runFaultSubject(() =>
	runEveryReleaseUntouched(() => {
		tallyReached = true;
		harness.report();
	}),
);
