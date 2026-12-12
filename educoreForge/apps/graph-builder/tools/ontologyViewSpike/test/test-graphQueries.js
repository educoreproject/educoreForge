#!/usr/bin/env node
'use strict';

// test-graphQueries.js — step 9: the statements the spike asks, the readers of their rows, and the identity rule (rules 3 and
// 4) stated as a grouping, checked against edc:MeaningIdentityShape on hand-made rows. No server is touched.
//
// PROVES:
//   (a) every statement is read-only, and a statement carrying a write clause is refused by name
//   (b) the grouped identity leaves RANGE out (as the SPARQL constraint does) and keys on hub and hub version
//   (c) on the fixture rows, the local grouping finds no duplicate and the shape agrees (both empty)
//   (d) a planted duplicate (a second property meaning with the first's domain and property but a different range) is
//       found by the grouping AND by the shape, and the two name the same two meanings: agreement holds
//   (e) the page readers turn page rows into the exporters' row objects (nulls from OPTIONAL MATCH dropped)
// RED TWINS: RANGE counted as identity; the write-clause guard off; agreement blind to what only the shape found.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: read-only statements and the identity rule as a grouping, against the shape
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
const fs = require('fs');
const path = require('path');
const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(TREE_ROOT, 'test', 'testLib', 'harness'))(moduleName);
const { spikeConfig, SPIKE_DIRECTORY_PATH, scratchDirectoryPath, runPython, runChecksWithTwins, check } = require('./testSupport');
const { makeMeaningExporter } = require(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'meaningExporter'));
const viewIri = require(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'viewIri'));

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'graphQueries.js');
const viewRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, 'graphViewRules.json'), 'utf8'));
const turtleFacts = JSON.parse(runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]).stdoutText);
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'meaningRows.json'), 'utf8'));
const termCurieSet = new Set(turtleFacts.termList.filter((oneTerm) => oneTerm.usedByShapeList.indexOf('edc:MeaningIdentityShape') !== -1).map((oneTerm) => oneTerm.term));
const exporter = makeMeaningExporter({ viewRules, turtleFacts, standardVersionBySourceKey: fixture.standardVersionBySourceKey, termCurieSet });

const duplicateRow = JSON.parse(JSON.stringify(fixture.meaningRowList[2]));
duplicateRow.stableId = duplicateRow.stableId.replace(/c{64}$/, 'f'.repeat(64));
duplicateRow.outEdgeList = duplicateRow.outEdgeList.map((oneEdge) => (oneEdge.edgeType === 'HAS_CEDS_RANGE' ? Object.assign({}, oneEdge, { targetStableId: 'https://w3id.org/CEDStandards/terms/C999999' }) : oneEdge));
const plantedRowList = fixture.meaningRowList.concat([duplicateRow]);

const shapeRunOf = (rowList, fileName) => {
	const filePath = path.join(scratchDirectoryPath, fileName);
	fs.writeFileSync(filePath, `${rowList.map((oneRow) => exporter.meaningLinesOf(oneRow).lineList.join('\n')).join('\n')}\n`);
	const ran = runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'runShapes.py'), [], JSON.stringify({ ontologyFilePath: spikeConfig.ontologyFilePath, shapesFilePath: spikeConfig.shapesFilePath, dataFilePathList: [filePath], shapeCurieList: ['edc:MeaningIdentityShape'] }));
	return JSON.parse(ran.stdoutText);
};
const cleanShape = shapeRunOf(fixture.meaningRowList, 'identityClean.nt');
const plantedShape = shapeRunOf(plantedRowList, 'identityPlanted.nt');
const meaningIriOfStableId = (stableId) => viewIri.meaningIriFor(stableId).iri;

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const { makeGraphQueries, identityAgreementOf, localIdentityGroupingOf } = require(modulePath);
	const queries = makeGraphQueries(viewRules);
	const statementNameList = ['standardVersionList', 'hubList', 'meaningCount', 'claimCountByEdgeType', 'meaningPage', 'claimPage', 'judgedPairCounts', 'identityGrouped', 'identitySampleMemberList'];
	const statementList = statementNameList.map((statementName) => queries.statementFor(statementName, statementName.indexOf('Page') !== -1 ? '' : 6000, 5000));
	statementList.push(queries.statementFor('elementPage', '', 5000, ['HAS_CEDS_PROPERTY', 'HAS_CTDL_PROPERTY']));
	const elementPageText = statementList[statementList.length - 1].cypherText || '';
	const clueText = queries.statementFor('graphClueList').cypherText || '';
	const allElementText = queries.statementFor('allElementPage', '', 5000).cypherText || '';
	const elementRow = queries.elementRowOf(['UseCase usecase:ref/x', 'usecase:ref/x', 'UseCase', 'DmeExternalReference', 'X ref']);
	const identityText = queries.statementFor('identityGrouped').cypherText || '';
	const cleanGrouping = localIdentityGroupingOf(fixture.meaningRowList);
	const plantedGrouping = localIdentityGroupingOf(plantedRowList);
	const duplicateListOf = (grouping) => grouping.reduce((soFar, one) => soFar.concat(one.duplicateGroupList), []);
	const cleanAgreement = identityAgreementOf({ groupedDuplicateGroupList: duplicateListOf(cleanGrouping), shapeViolatingFocusIriList: cleanShape.violatingFocusIriListByTopShape['edc:MeaningIdentityShape'], meaningIriOfStableId });
	const plantedAgreement = identityAgreementOf({ groupedDuplicateGroupList: duplicateListOf(plantedGrouping), shapeViolatingFocusIriList: plantedShape.violatingFocusIriListByTopShape['edc:MeaningIdentityShape'], meaningIriOfStableId });
	const shapeOnlyAgreement = identityAgreementOf({ groupedDuplicateGroupList: [], shapeViolatingFocusIriList: plantedShape.violatingFocusIriListByTopShape['edc:MeaningIdentityShape'], meaningIriOfStableId });
	const writeStatement = (() => {
		const guarded = require(modulePath).readOnlyRefusalOf('MATCH (m) SET m.x = 1 RETURN m');
		return guarded;
	})();
	const meaningRow = queries.meaningRowOf(['m1', 'term', null, 'aa', [['CEDS', '14.0.0.0']], [[null, null, null, null]]]);
	const claimRow = queries.claimRowOf(['a1', 'EXACT_MATCH', ['s1', 'EdFi', 'DmeProperty'], ['m1', 'CEDS', null, true], queries.claimPropertyNameList.map((propertyName) => (propertyName === 'judgeIdentity' ? 'jev:x' : null)), [null, null, null]]);
	return [
		check('every statement is read-only', statementList.every((one) => one.cypherText && !one.error), JSON.stringify(statementList.filter((one) => one.error))),
		check('a statement with a write clause is refused by name', /carries SET/.test(writeStatement || ''), String(writeStatement)),
		check('the element page asks for external references and property-slot targets, keyed on source and stableId', elementPageText.indexOf("n.role = 'DmeExternalReference'") !== -1 && elementPageText.indexOf("['HAS_CEDS_PROPERTY', 'HAS_CTDL_PROPERTY']") !== -1 && elementPageText.indexOf("n._source + ' ' + n.stableId > ''") !== -1, elementPageText),
		check('the all-element page asks for every element role and no other', /n.role IN \['DmeActor', 'DmeClass', .*'DmeVocabularyTerm'\]/.test(allElementText) && allElementText.indexOf('DmeLayerRoot') === -1 && (allElementText.match(/'Dme/g) || []).length === 21, allElementText),
		check('the clue statement reads UsagePattern question, cypher and caveat', clueText === 'MATCH (u:UsagePattern) RETURN u.stableId, u.question, u.cypher, u.caveat ORDER BY u.stableId LIMIT 5000', clueText),
		check('the element page reader names stableId, source, role and name', JSON.stringify(elementRow) === '{"stableId":"usecase:ref/x","source":"UseCase","role":"DmeExternalReference","name":"X ref"}', JSON.stringify(elementRow)),
		check('the grouped identity leaves RANGE out', identityText.indexOf('_RANGE') === -1 && identityText.indexOf("'_DOMAIN'") !== -1, identityText),
		check('the grouped identity keys on hub and hub version', identityText.indexOf("h.hubName + '@' + h.version") !== -1, identityText),
		check('the fixture has 3 non-term and 2 term identities, no duplicate', JSON.stringify(cleanGrouping.map((one) => [one.identityCount, one.meaningCount, one.duplicateGroupList.length])) === '[[3,3,0],[2,2,0]]', JSON.stringify(cleanGrouping)),
		check('on the clean fixture the shape and the grouping agree (both empty)', cleanShape.conforms === true && cleanAgreement.agrees === true, JSON.stringify({ cleanAgreement, conforms: cleanShape.conforms })),
		check('a planted duplicate with a different range is found by the grouping', duplicateListOf(plantedGrouping).length === 1 && duplicateListOf(plantedGrouping)[0].length === 2, JSON.stringify(plantedGrouping)),
		check('the planted duplicate is found by the shape at both meanings', plantedShape.conforms === false && plantedShape.violatingFocusIriListByTopShape['edc:MeaningIdentityShape'].length === 2, JSON.stringify(plantedShape.violatingFocusIriListByTopShape)),
		check('on the planted fixture the two verdicts name the same meanings', plantedAgreement.agrees === true && plantedAgreement.groupedCount === 2, JSON.stringify(plantedAgreement)),
		check('a duplicate only the shape found is a disagreement', shapeOnlyAgreement.agrees === false && shapeOnlyAgreement.onlyShapeList.length === 2, JSON.stringify(shapeOnlyAgreement)),
		check('the meaning page reader drops the null edge OPTIONAL MATCH yields', meaningRow.outEdgeList.length === 0 && meaningRow.inHubList[0].version === '14.0.0.0', JSON.stringify(meaningRow)),
		check('the claim page reader keeps only present properties and no judged subject when none', JSON.stringify(claimRow.edgePropertyByName) === '{"judgeIdentity":"jev:x"}' && claimRow.judgedSubjectNode === null && claimRow.endNode.isMeaning === true, JSON.stringify(claimRow)),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'elementPageForgetsReferences', fromText: "`AND (n.role = ${cypherStringOf(externalReferenceRoleValue)} OR EXISTS", toText: "`AND (false OR EXISTS", expectRedLabel: 'the element page asks for external references and property-slot targets, keyed on source and stableId' },
		{ twinName: 'rangeIsIdentity', fromText: "const IDENTITY_SLOT_SUFFIX_LIST = ['_DOMAIN', '_PROPERTY', '_VALUE', '_QUALIFIER', '_TERM'];", toText: "const IDENTITY_SLOT_SUFFIX_LIST = ['_DOMAIN', '_PROPERTY', '_VALUE', '_QUALIFIER', '_TERM', '_RANGE'];", expectRedLabel: 'a planted duplicate with a different range is found by the grouping' },
		{ twinName: 'writeGuardOff', fromText: 'const WRITE_CLAUSE_PATTERN = /\\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|CALL|LOAD|FOREACH|DROP)\\b/i;', toText: 'const WRITE_CLAUSE_PATTERN = /^\\b$/;', expectRedLabel: 'a statement with a write clause is refused by name' },
		{ twinName: 'agreementBlindToShapeOnly', fromText: 'return { agrees: onlyGroupedList.length === 0 && onlyShapeList.length === 0,', toText: 'return { agrees: onlyGroupedList.length === 0,', expectRedLabel: 'a duplicate only the shape found is a disagreement' },
	],
});
harness.report();
