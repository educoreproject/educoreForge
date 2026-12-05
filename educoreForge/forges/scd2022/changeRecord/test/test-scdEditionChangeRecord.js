#!/usr/bin/env node
'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: the change record between the SCD editions (odite P1c, ruling R7): pinned counts, pinned changes, four RED twins
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     Over the two REAL forge outputs (forges/scd2022, the older; forges/scd, the newer) and bridges/scd2022EditionPairing.json:
     (a) the counts by status, pinned: kept-same 39, kept-changed 19, added 58, removed 0, iriMoved 0 (the P1c survey estimated
         about 19 / 39 / 58 / 0 by hand, section 5, from the section 4 pair table measured by a scratch parser);
     (b) each kept-changed row and the properties it changed, pinned, and checked by hand against SURVEY-P1c section 4;
     (c) the added rows by role (50 draft properties, 8 namespace nodes), every row's pairBasis classAlias, the grammar differences;
     (d) the RED twins: a planted changed cell, a dropped row, an added row, a moved IRI; each moves the counts exactly as it should.
     Pure: no Docker, no network.
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
require('../../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const path = require('path');

const FORGES_DIR_PATH = path.join(__dirname, '..', '..', '..');
const CHANGE_RECORD_PATH = path.join(__dirname, '..', 'scdEditionChangeRecord.js');
const editionPairing = require(path.join(__dirname, '..', '..', 'bridges', 'scd2022EditionPairing.json'));

const EXPECTED_COUNT_BY_STATUS = Object.freeze({ 'kept-same': 39, 'kept-changed': 19, added: 58, removed: 0, iriMoved: 0 });
// (b) checked by hand against SURVEY-P1c §4: the 15 property pairs of its table, the two classes whose cited Table 1 NOTE changed
// (NOTE 1 and NOTE 3), and the two method values (the draft's Table 7 has only 2 of 4 cells, its D2, so domain and range differ)
const EXPECTED_CHANGED_TEXT = [
	'scd2022:CompetencyDefinition:referencedNotes',
	'scd2022:CompetencyDefinition/hasCriterion:description',
	'scd2022:CompetencyDefinition/referenceCode:description,cardinality',
	'scd2022:CompetencyFramework/hasCompetencyDefinition:description',
	'scd2022:CompetencyFramework/hasRubric:description',
	'scd2022:CompetencyFramework/resourceAssociation:description',
	'scd2022:ResourceAssociation/associationType:description,referencedNotes',
	'scd2022:Rubric:referencedNotes',
	'scd2022:Rubric/description:description',
	'scd2022:Rubric/method/vocab/automated:range~rangeIncludes,domain',
	'scd2022:Rubric/method/vocab/manual:range~rangeIncludes,domain',
	'scd2022:Rubric/rubricCriterion:description',
	'scd2022:RubricCriterion/category:range~rangeIncludes',
	'scd2022:RubricCriterion/description:range~rangeIncludes',
	'scd2022:RubricCriterion/name:range~rangeIncludes',
	'scd2022:RubricCriterion/position:description',
	'scd2022:RubricCriterionLevel/description:range~rangeIncludes',
	'scd2022:RubricCriterionLevel/feedback:range~rangeIncludes',
	'scd2022:RubricCriterionLevel/position:description',
].sort().join('|');
const EXPECTED_ADDED_COUNT_BY_ROLE = Object.freeze({ DmeProperty: 50, DmeSupport: 8 });
// the draft's Clause 8 grammar, reported once by name (not as 58 changed rows); the 2022 side has none
const EXPECTED_GRAMMAR_TEXT = 'newer:namespaceIri:8|newer:namespaceStandard:8|newer:scdAnnotation:106|newer:termDescription:106|newer:termIri:100|newer:termNamespace:100';

const isPresent = fs.existsSync(CHANGE_RECORD_PATH) && Array.isArray(editionPairing.notComparedPropertyNameList);
const absenceText = 'not checked: changeRecord/scdEditionChangeRecord.js (or the pairing file\'s notComparedPropertyNameList) is absent';
const cloneJson = (candidate) => JSON.parse(JSON.stringify(candidate));
const sortedPairText = (countByName) => JSON.stringify(countByName, Object.keys(countByName).sort());
const parserDescriptorValueOf = ({ token, name }) => (fs.readFileSync(path.join(FORGES_DIR_PATH, token, 'parserDescriptor.ini'), 'utf8').match(new RegExp(`^${name}=(.*)$`, 'm')) || [])[1];
const forgedStandardOf = ({ token }, callback) => {
	const bundleDirPath = path.join(FORGES_DIR_PATH, token);
	const sourcePath = path.join(bundleDirPath, 'assets', 'standardSourceData', parserDescriptorValueOf({ token, name: 'defaultSnapshot' }), parserDescriptorValueOf({ token, name: 'sourceFile' }));
	require(path.join(bundleDirPath, parserDescriptorValueOf({ token, name: 'entryModule' })))({ embedder: null }).forge({ sourcePath, owner: moduleName, skipEmbedding: true }, callback);
};

const LABEL_LIST = Object.freeze([
	'a_counts the counts by status are the pinned ones', 'b_changed each kept-changed row and its changed properties, as checked by hand',
	'c_added the added rows by role', 'c_basis every row carries pairBasis classAlias', 'c_grammar the draft-only properties are reported once, by name and count',
	'd_twin planted changed cell: one kept-same row becomes kept-changed, naming the cell', 'd_twin dropped row: its older twin becomes removed',
	'd_twin added row: one more added', 'd_twin moved IRI: one pair becomes iriMoved',
]);

forgedStandardOf({ token: 'scd2022' }, (olderError, olderForgeResult) => forgedStandardOf({ token: 'scd' }, (newerError, newerForgeResult) => {
	harness.section('the two forges, in process');
	harness.equal('the scd2022 forge', String(olderError || ''), '');
	harness.equal('the scd forge', String(newerError || ''), '');
	if (!isPresent || olderError || newerError) {
		LABEL_LIST.forEach((oneLabel) => harness.ok(oneLabel, false, isPresent ? 'not checked: a forge refused' : absenceText));
		harness.report();
		return;
	}
	const { changeRecordOf } = require(CHANGE_RECORD_PATH);
	const record = changeRecordOf({ olderForgeResult, newerForgeResult, editionPairing });
	harness.section('(a) to (c) the record over the real editions');
	harness.equal(LABEL_LIST[0], sortedPairText(record.countByStatus || {}), sortedPairText(EXPECTED_COUNT_BY_STATUS));
	const changedText = (record.rowList || []).filter((oneRow) => oneRow.status === 'kept-changed').map((oneRow) => `${oneRow.olderStableId}:${oneRow.changeList.map((oneChange) => (oneChange.olderPropertyName === oneChange.newerPropertyName ? oneChange.olderPropertyName : `${oneChange.olderPropertyName}~${oneChange.newerPropertyName}`)).join(',')}`).sort().join('|');
	harness.equal(LABEL_LIST[1], changedText, EXPECTED_CHANGED_TEXT);
	const addedCountByRole = (record.rowList || []).filter((oneRow) => oneRow.status === 'added').reduce((byRole, oneRow) => ({ ...byRole, [oneRow.role]: (byRole[oneRow.role] || 0) + 1 }), {});
	harness.equal(LABEL_LIST[2], sortedPairText(addedCountByRole), sortedPairText(EXPECTED_ADDED_COUNT_BY_ROLE));
	harness.ok(LABEL_LIST[3], (record.rowList || []).length === 116 && record.rowList.every((oneRow) => oneRow.pairBasis === 'classAlias'), `${(record.rowList || []).length} rows`);
	harness.equal(LABEL_LIST[4], (record.grammarDifferenceList || []).map((oneEntry) => `${oneEntry.side}:${oneEntry.propertyName}:${oneEntry.nodeCount}`).join('|'), EXPECTED_GRAMMAR_TEXT);

	harness.section('(d) the RED twins: each moves the pinned counts exactly as it should');
	const countsAfter = ({ mutateOlder, mutateNewer }) => {
		const olderCopy = cloneJson({ nodes: olderForgeResult.nodes, edges: olderForgeResult.edges });
		const newerCopy = cloneJson({ nodes: newerForgeResult.nodes, edges: newerForgeResult.edges });
		(mutateOlder || (() => {}))(olderCopy);
		(mutateNewer || (() => {}))(newerCopy);
		return changeRecordOf({ olderForgeResult: olderCopy, newerForgeResult: newerCopy, editionPairing });
	};
	const movedBy = (deltaByStatus) => sortedPairText(Object.keys(EXPECTED_COUNT_BY_STATUS).reduce((byStatus, oneStatus) => ({ ...byStatus, [oneStatus]: EXPECTED_COUNT_BY_STATUS[oneStatus] + (deltaByStatus[oneStatus] || 0) }), {}));
	const plantedRecord = countsAfter({ mutateNewer: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd:Rubric/name').properties.description = 'Planted text.'; } });
	harness.ok(LABEL_LIST[5], sortedPairText(plantedRecord.countByStatus) === movedBy({ 'kept-same': -1, 'kept-changed': 1 }) && plantedRecord.rowList.some((oneRow) => oneRow.olderStableId === 'scd2022:Rubric/name' && oneRow.changeList.some((oneChange) => oneChange.newerText === 'Planted text.')), sortedPairText(plantedRecord.countByStatus));
	const droppedRecord = countsAfter({ mutateNewer: (graph) => { graph.nodes = graph.nodes.filter((oneNode) => oneNode.stableId !== 'scd:Rubric/name'); } });
	harness.ok(LABEL_LIST[6], sortedPairText(droppedRecord.countByStatus) === movedBy({ 'kept-same': -1, removed: 1 }) && droppedRecord.rowList.some((oneRow) => oneRow.status === 'removed' && oneRow.olderStableId === 'scd2022:Rubric/name'), sortedPairText(droppedRecord.countByStatus));
	const addedRecord = countsAfter({ mutateNewer: (graph) => { const templateNode = graph.nodes.find((oneNode) => oneNode.stableId === 'scd:Rubric/name'); graph.nodes.push({ ...cloneJson(templateNode), stableId: 'scd:Rubric/addedProperty' }); } });
	harness.ok(LABEL_LIST[7], sortedPairText(addedRecord.countByStatus) === movedBy({ added: 1 }), sortedPairText(addedRecord.countByStatus));
	const movedRecord = countsAfter({
		mutateOlder: (graph) => { graph.nodes.find((oneNode) => oneNode.stableId === 'scd2022:RubricCriterionLevel/score').properties.termIri = 'https://w3id.org/CEDStandards/terms/P000001'; },
		mutateNewer: (graph) => { void graph; },
	});
	harness.ok(LABEL_LIST[8], sortedPairText(movedRecord.countByStatus) === movedBy({ 'kept-same': -1, iriMoved: 1 }), sortedPairText(movedRecord.countByStatus));
	harness.report();
}));
