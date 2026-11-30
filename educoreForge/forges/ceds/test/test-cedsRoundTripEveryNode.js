#!/usr/bin/env node
'use strict';

// test-cedsRoundTripEveryNode.js — the CEDS round trip uses every graph node exactly once (deep review F-10, Build 5a-2).
// ALL PURE: no Docker, no network, no embedding.
//
// The CEDS compile turns each node row into RDF statements about the node's uri, and the canonicalizer keeps statements in a
// Map keyed by the statement (lib/roundTripCanonical.js), so a second node with the same content makes the same statements and
// collapses into the first: two graph nodes for one CEDS thing came back clean. Edit-history entries and restrictions are filed
// under the owner named in their uri; one whose owner is no subject was never written, and nothing said so. A second
// DmeStandardRoot was never read at all.
//
// This suite forges CEDS in memory, builds the rows the bolt reader returns (makeNeo4jCedsReader: every ForgedNode of
// _source CEDS per role, in stableId order, projected to READ_PROPERTY_NAMES, plus its three edge-pair reads), plants each fault
// in those rows, and hands them to assembleCedsGraph, the step every CEDS reader goes through:
//   control, harmlessReorder ........... accepted
//   sameContent<role> (seven roles) .... a copy with only the stableId changed: refused, naming the uri and both nodes
//   secondRoot ......................... a second DmeStandardRoot under its own uri: refused
//   orphanEditHistoryEntry, orphanRestriction: owner uri is no subject: refused, naming the node
//   unfiledEditHistoryEntry ............ a uri without the '#editHistory/' separator: refused
// and runs the bundle's own validator end to end for the control (clean) and one same-content Property (refused).
//
// Run: node forges/ceds/test/test-cedsRoundTripEveryNode.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the CEDS round trip refuses a duplicate node, a second root and an unfiled nested record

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

const STANDARD_NAME = 'ceds';
const PLANT_SUFFIX = 'Build5a2Planted';
const EVERY_NODE_REFUSAL_RE = /uses every graph node exactly once/;

const forger = require(path.join(__dirname, '..', '..', '..', 'apps', 'graph-builder', 'apps', 'forger', 'forger'));
const compilerLib = require(path.join(__dirname, '..', 'lib', 'roundTripCompiler'))();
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

// the reader's role reads, in the order and under the argument names makeNeo4jCedsReader hands assembleCedsGraph
const ROW_LIST_NAME_BY_ROLE = {
	DmeStandardRoot: 'rootNodes',
	DmeClass: 'classNodes',
	DmeProperty: 'propertyNodes',
	DmeOptionSet: 'optionSetNodes',
	DmeOptionValue: 'optionValueNodes',
	DmeEditHistoryEntry: 'editHistoryEntryNodes',
	DmeRestriction: 'restrictionNodes',
	DmeVocabularyTerm: 'vocabularyTermNodes',
};
const CLASSLIKE_ROLE_LIST = ['DmeClass', 'DmeOptionSet'];

// readerRowsOf — the in-memory equivalent of makeNeo4jCedsReader.readAll before assembleCedsGraph
const readerRowsOf = (forged) => {
	const nodeByStableId = {};
	forged.nodes.forEach((oneNode) => {
		nodeByStableId[oneNode.stableId] = oneNode;
	});
	const projectedRowOf = (oneNode) => {
		const projected = {};
		compilerLib.READ_PROPERTY_NAMES.forEach((onePropertyName) => {
			const propertyValue = onePropertyName === 'stableId' ? oneNode.stableId : oneNode.properties[onePropertyName];
			projected[onePropertyName] = propertyValue === undefined ? null : propertyValue;
		});
		return projected;
	};
	const rows = {};
	Object.keys(ROW_LIST_NAME_BY_ROLE).forEach((oneRole) => {
		rows[ROW_LIST_NAME_BY_ROLE[oneRole]] = forged.nodes
			.filter((oneNode) => oneNode.properties._source === 'CEDS' && oneNode.properties.role === oneRole)
			.sort((left, right) => (left.stableId < right.stableId ? -1 : left.stableId > right.stableId ? 1 : 0))
			.map(projectedRowOf);
	});
	const roleOf = (stableId) => nodeByStableId[stableId] && nodeByStableId[stableId].properties.role;
	const uriOf = (stableId) => nodeByStableId[stableId].properties.uri;
	const pairListOf = (edgeFilter, reversed) =>
		forged.edges.filter(edgeFilter).map((oneEdge) => (reversed ? { from: uriOf(oneEdge.toRef.id), to: uriOf(oneEdge.fromRef.id) } : { from: uriOf(oneEdge.fromRef.id), to: uriOf(oneEdge.toRef.id) }));
	rows.subClassOfPairs = pairListOf((oneEdge) => oneEdge.type === 'SUBCLASS_OF' && CLASSLIKE_ROLE_LIST.includes(roleOf(oneEdge.fromRef.id)) && CLASSLIKE_ROLE_LIST.includes(roleOf(oneEdge.toRef.id)), false);
	rows.rangePairs = pairListOf((oneEdge) => (oneEdge.type === 'HAS_OPTION_SET' || oneEdge.type === 'REFERENCES') && roleOf(oneEdge.fromRef.id) === 'DmeProperty' && CLASSLIKE_ROLE_LIST.includes(roleOf(oneEdge.toRef.id)), false);
	rows.inSchemePairs = pairListOf((oneEdge) => oneEdge.type === 'HAS_VALUE' && roleOf(oneEdge.fromRef.id) === 'DmeOptionSet' && roleOf(oneEdge.toRef.id) === 'DmeOptionValue', true);
	return rows;
};

const copiedRowsOf = (rows) => {
	const copied = {};
	Object.keys(rows).forEach((oneListName) => {
		copied[oneListName] = rows[oneListName].map((oneRow) => ({ ...oneRow }));
	});
	return copied;
};

// each fault is one change to the reader's rows; plantedStableId is what the refusal must name
const FAULT_LIST = [
	...Object.keys(ROW_LIST_NAME_BY_ROLE).map((oneRole) => ({
		faultName: `sameContent${oneRole}`,
		plant: (rows) => {
			const rowListName = ROW_LIST_NAME_BY_ROLE[oneRole];
			const modelRow = rows[rowListName][0];
			const plantedRow = { ...modelRow, stableId: `${modelRow.stableId}${PLANT_SUFFIX}` };
			rows[rowListName].push(plantedRow);
			return plantedRow.stableId;
		},
	})),
	{
		faultName: 'secondRoot',
		plant: (rows) => {
			const modelRow = rows.rootNodes[0];
			const plantedRow = { ...modelRow, stableId: `${modelRow.stableId}${PLANT_SUFFIX}`, uri: `${modelRow.uri}${PLANT_SUFFIX}` };
			rows.rootNodes.push(plantedRow);
			return plantedRow.stableId;
		},
	},
	{
		faultName: 'orphanEditHistoryEntry',
		plant: (rows) => {
			const modelRow = rows.editHistoryEntryNodes[0];
			const plantedUri = modelRow.uri.replace('#editHistory/', `${PLANT_SUFFIX}#editHistory/`);
			const plantedRow = { ...modelRow, stableId: `${modelRow.stableId}${PLANT_SUFFIX}`, uri: plantedUri };
			rows.editHistoryEntryNodes.push(plantedRow);
			return plantedRow.stableId;
		},
	},
	{
		faultName: 'orphanRestriction',
		plant: (rows) => {
			const modelRow = rows.restrictionNodes[0];
			const plantedUri = modelRow.uri.replace('#restriction/', `${PLANT_SUFFIX}#restriction/`);
			const plantedRow = { ...modelRow, stableId: `${modelRow.stableId}${PLANT_SUFFIX}`, uri: plantedUri };
			rows.restrictionNodes.push(plantedRow);
			return plantedRow.stableId;
		},
	},
	{
		faultName: 'unfiledEditHistoryEntry',
		plant: (rows) => {
			const modelRow = rows.editHistoryEntryNodes[0];
			const plantedRow = { ...modelRow, stableId: `${modelRow.stableId}${PLANT_SUFFIX}`, uri: modelRow.uri.replace('#editHistory/', `#${PLANT_SUFFIX}/`) };
			rows.editHistoryEntryNodes.push(plantedRow);
			return plantedRow.stableId;
		},
	},
];

const assembleOutcomeOf = (rows, callback) => compilerLib.assembleCedsGraph(rows, (assembleError) => callback(assembleError || ''));

const runAssembleSection = (baseRows, callback) => {
	harness.section('assembleCedsGraph: every node row used exactly once');
	Object.keys(ROW_LIST_NAME_BY_ROLE).forEach((oneRole) => {
		harness.ok(`the forged graph holds a ${oneRole} to plant from`, baseRows[ROW_LIST_NAME_BY_ROLE[oneRole]].length > 0, 'none forged');
	});
	assembleOutcomeOf(copiedRowsOf(baseRows), (controlError) => {
		harness.equal('control: accepted', controlError, '');
		const reorderedRows = copiedRowsOf(baseRows);
		Object.keys(reorderedRows).forEach((oneListName) => reorderedRows[oneListName].reverse());
		assembleOutcomeOf(reorderedRows, (reorderError) => {
			harness.equal('harmlessReorder (every row list reversed): accepted', reorderError, '');
			const runFault = (faultIndex) => {
				if (faultIndex >= FAULT_LIST.length) {
					callback();
					return;
				}
				const { faultName, plant } = FAULT_LIST[faultIndex];
				const plantedRows = copiedRowsOf(baseRows);
				const plantedStableId = plant(plantedRows);
				assembleOutcomeOf(plantedRows, (faultError) => {
					harness.match(`${faultName}: refused`, faultError, EVERY_NODE_REFUSAL_RE);
					harness.ok(`${faultName}: the refusal names the planted node`, faultError.includes(plantedStableId), faultError.slice(0, 300) || 'accepted');
					runFault(faultIndex + 1);
				});
			};
			runFault(0);
		});
	});
};

// the bundle's own validator, end to end, over a reader that hands it the rows
const validatorOutcomeOf = (rows, callback) => {
	const outputPath = fs.mkdtempSync(path.join(os.tmpdir(), 'cedsEveryNode-'));
	const reader = { readAll: (readCallback) => compilerLib.assembleCedsGraph(rows, readCallback), close: (closeCallback) => closeCallback('') };
	roundTripValidator.validateWithReader({ reader, snapshotPath: resolvedBundle.snapshotDirPath, outputPath }, (validateError, verdict) => {
		fs.rmSync(outputPath, { recursive: true, force: true });
		callback({ validateError: validateError || '', verdict });
	});
};
const isClean = ({ validateError, verdict }) => validateError === '' && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.contentGapTotal === 0;
const outcomeDetailOf = ({ validateError, verdict }) => (validateError ? `refused: ${validateError.slice(0, 300)}` : `invented ${verdict.inventedTotal}, contentGap ${verdict.contentGapTotal}, clean ${verdict.roundTripClean}`);

const runValidatorSection = (baseRows, callback) => {
	harness.section('the CEDS roundTripValidator, end to end');
	validatorOutcomeOf(copiedRowsOf(baseRows), (controlOutcome) => {
		harness.ok('control: the round trip is clean', isClean(controlOutcome), outcomeDetailOf(controlOutcome));
		const plantedRows = copiedRowsOf(baseRows);
		const sameContentPropertyFault = FAULT_LIST.find((oneFault) => oneFault.faultName === 'sameContentDmeProperty');
		const plantedStableId = sameContentPropertyFault.plant(plantedRows);
		validatorOutcomeOf(plantedRows, (faultOutcome) => {
			harness.match('sameContentDmeProperty: the round trip refuses', faultOutcome.validateError, EVERY_NODE_REFUSAL_RE);
			harness.ok('sameContentDmeProperty: the refusal names the planted node', faultOutcome.validateError.includes(plantedStableId), outcomeDetailOf(faultOutcome));
			callback();
		});
	});
};

const bundle = require(resolvedBundle.entryPath)({ embedder: null });
bundle.forge({ sourcePath: resolvedBundle.defaultSource, owner: 'test', skipEmbedding: true }, (forgeError, forged) => {
	if (forgeError) {
		harness.ok('the CEDS bundle forges in memory', false, String(forgeError).slice(0, 300));
		tallyReached = true;
		harness.report();
		return;
	}
	const baseRows = readerRowsOf(forged);
	runAssembleSection(baseRows, () => {
		runValidatorSection(baseRows, () => {
			tallyReached = true;
			harness.report();
		});
	});
});
