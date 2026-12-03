#!/usr/bin/env node
'use strict';

// test-graphStructureCheck.js — gate for campaign P4a, PLAN G5 (instance structure, every standard with instances) and G6
// (code lists: ownership, counts per standard, the frozen source census). Pure: the row builders of
// lib/graph-structure-check.js over scripted Cypher rows, and the source-census loader over a scratch forge tree.
//
// PROVES:
//   (a) good instance rows (one declaration, one owner by the declared edge for the label suffix) -> pass
//   (b) instances short of one owner, or of one declaration -> fail naming the standard and the edge
//   (c) a declaration with instances that also carries its own match edge -> fail (its mappings would count twice)
//   (d) an instance label matching no declared suffix -> fail BY NAME (its owner edge is never guessed)
//   (e) an option value without exactly one owning set -> fail naming the standard
//   (f) a standard whose counts differ from its frozen source census -> fail naming the census file
//   (g) a standard with no source census is NAMED as not compared (never passed as compared)
//   (h) ⟪forgeClean R2⟫ rootOwnership is a VERDICT: a standard whose root reaches every content node passes; ONE planted
//       orphan fails the row naming the standard, its role and the orphan's stableId
//   (j) ⟪forgeClean R2⟫ the orphan names are the content stableIds the reached list lacks, sorted
//   (i) the census loader refuses a declared census file that is absent, by name
//   (k) ⟪lane FIX, Fix 3⟫ dmeTextField is a VERDICT (graph-contract DME_TEXT_FIELD_RULE): the rows MEASURED on
//       GOLD_EVAL_261009_ct17 (PESC CollegeTranscript 1.8.0: 0 of 1,476 declarations described, 1,452 documentation texts
//       without description) FAIL naming PESC and not CEDS; a standard with some description but one text left only in
//       documentation fails; a standard with declarations and no description at all fails; the fixed rows pass
//   (l) ⟪lane BM25⟫ fulltextIndex is a VERDICT (graph-contract §10b): the rows MEASURED on GOLD_EVAL_261009_ct17text (no
//       FULLTEXT index; 141,838 vector-searched nodes) FAIL as absent; the declared index passes; an index over another
//       property list, a second index and an index not named <graph>_fulltext each FAIL by name; the 101 PESC DmeClass nodes
//       with no name and no description PASS with their gap NAMED (per standard and role, and in measured); a graph with no
//       vectors and no fulltext index PASSES saying it has no search leg of either kind (replay builds both or neither)
//   (m) ⟪guardFixes Build 5b, F-10⟫ ownershipRule is a VERDICT: Cypher-shaped rows (a group split in two) merge and pass; an
//       undeclared use fails naming the first child and source; the check is refused by name without the declarations
// RED TWINS (in memory, module double): ownershipUseRowsDropped -> (m) (the load refusal has no twin: without it the read
// throws inside the driver's promise and the suite stops, which is red but not an assertion); ownerRuleIgnored -> (b); ownMatchEdgeIgnored -> (c); suffixGuessed -> (d);
// valueOwnershipIgnored -> (e); censusMismatchIgnored -> (f); uncomparedHidden -> (g); absentCensusSkipped -> (i);
// orphanIgnored, orphanNotNamed -> (h); reachedListIgnored -> (j); undescribedStandardIgnored, sourceTextOnlyIgnored -> (k);
// fulltextAbsenceIgnored, fulltextShapeIgnored, fulltextSuffixIgnored, fulltextGapUnnamed, vectorlessGraphFailed -> (l).

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: the graph-structure checks (instance structure, code lists, root ownership)
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const vocabulary = require('../../../lib/vocabulary/vocabulary');
const { loadBuildJsDouble } = require('../../../lib/bridge-framework/test/testSupport/bridgeTwinFactories');

const CHECK_PATH = path.join(__dirname, '..', 'lib', 'graph-structure-check.js');
const checkFor = (mutationList) => (mutationList.length === 0 ? require(CHECK_PATH) : loadBuildJsDouble({ buildJsPath: CHECK_PATH, mutationList }));

// INSTANCE_STRUCTURE_CYPHER answers one row per (standard, label set, owner edge type); the declared owner row is judged
const instanceRowsFor = ({ standardName, labelList, judgedOwnerEdgeType, instanceCount, oneDeclarationInstanceCount, oneOwnerInstanceCount }) => ['HAS_FIELD', 'HAS_CHILD'].map((ownerEdgeType) => ({
	standardName, labelList, ownerEdgeType, instanceCount, oneDeclarationInstanceCount,
	oneOwnerInstanceCount: ownerEdgeType === judgedOwnerEdgeType ? oneOwnerInstanceCount : 0,
}));
const GOOD_INSTANCE_ROWS = [
	...instanceRowsFor({ standardName: 'SIFTOY', labelList: ['ForgedNode', 'DmeInstance', 'SifToyField'], judgedOwnerEdgeType: 'HAS_FIELD', instanceCount: 10, oneDeclarationInstanceCount: 10, oneOwnerInstanceCount: 10 }),
	...instanceRowsFor({ standardName: 'PESCTOY', labelList: ['ForgedNode', 'DmeInstance', 'PescToyOccurrence'], judgedOwnerEdgeType: 'HAS_CHILD', instanceCount: 7, oneDeclarationInstanceCount: 7, oneOwnerInstanceCount: 7 }),
];
const GOOD_DECLARATION_ROWS = [
	{ standardName: 'SIFTOY', declarationCount: 4, instanceCountMismatchCount: 0, declarationWithOwnMatchEdgeCount: 0 },
	{ standardName: 'PESCTOY', declarationCount: 3, instanceCountMismatchCount: 0, declarationWithOwnMatchEdgeCount: 0 },
];
const GOOD_OPTION_SET_ROWS = [{ standardName: 'PESCTOY', optionSetCount: 3, emptyOptionSetCount: 0 }, { standardName: 'HUBTOY', optionSetCount: 2, emptyOptionSetCount: 1 }];
const GOOD_OPTION_VALUE_ROWS = [{ standardName: 'PESCTOY', optionValueCount: 30, oneOptionSetValueCount: 30 }, { standardName: 'HUBTOY', optionValueCount: 5, oneOptionSetValueCount: 5 }];
const SOURCE_CENSUS = { PESCTOY: { optionSetCount: 3, optionValueCount: 30, censusFilePath: 'forges/pesctoy/lib/releaseCensus.json' } };

const conjunctJudgeByRefId = {
	a_goodInstancesPass: (mutationList, done) => {
		const row = checkFor(mutationList).instanceStructureRowFor({ instanceRowList: GOOD_INSTANCE_ROWS, declarationRowList: GOOD_DECLARATION_ROWS });
		done({ pass: row.verdict === 'pass' && row.checkName === 'instanceStructure' && Object.keys(row.measuredByStandard).length === 2, detail: `${row.verdict}: ${row.detail}` });
	},
	b_ownerOrDeclarationShortFails: (mutationList, done) => {
		const check = checkFor(mutationList);
		const ownerRow = check.instanceStructureRowFor({ instanceRowList: instanceRowsFor({ standardName: 'SIFTOY', labelList: ['DmeInstance', 'SifToyField'], judgedOwnerEdgeType: 'HAS_FIELD', instanceCount: 10, oneDeclarationInstanceCount: 10, oneOwnerInstanceCount: 9 }), declarationRowList: [] });
		const declarationRow = check.instanceStructureRowFor({ instanceRowList: instanceRowsFor({ standardName: 'PESCTOY', labelList: ['DmeInstance', 'PescToyOccurrence'], judgedOwnerEdgeType: 'HAS_CHILD', instanceCount: 7, oneDeclarationInstanceCount: 6, oneOwnerInstanceCount: 7 }), declarationRowList: [] });
		done({ pass: ownerRow.verdict === 'fail' && /SIFTOY: 1 of 10 instance\(s\) lack exactly one incoming HAS_FIELD/.test(ownerRow.detail) && declarationRow.verdict === 'fail' && /PESCTOY: 1 of 7 instance\(s\) lack exactly one HAS_INSTANCE/.test(declarationRow.detail), detail: `${ownerRow.detail} | ${declarationRow.detail}` });
	},
	c_declarationOwnMatchEdgeFails: (mutationList, done) => {
		const row = checkFor(mutationList).instanceStructureRowFor({ instanceRowList: GOOD_INSTANCE_ROWS, declarationRowList: [{ ...GOOD_DECLARATION_ROWS[0], declarationWithOwnMatchEdgeCount: 2 }] });
		done({ pass: row.verdict === 'fail' && /SIFTOY: 2 declaration\(s\) with instances also carry a match edge/.test(row.detail), detail: row.detail });
	},
	d_unknownLabelSuffixFailsByName: (mutationList, done) => {
		const row = checkFor(mutationList).instanceStructureRowFor({ instanceRowList: instanceRowsFor({ standardName: 'NEWTOY', labelList: ['DmeInstance', 'NewToyMention'], judgedOwnerEdgeType: 'HAS_FIELD', instanceCount: 4, oneDeclarationInstanceCount: 4, oneOwnerInstanceCount: 4 }), declarationRowList: [] });
		done({ pass: row.verdict === 'fail' && /NEWTOY: 4 instance\(s\) labelled DmeInstance:NewToyMention match 0 declared label suffixes/.test(row.detail), detail: row.detail });
	},
	e_valueWithoutOneSetFails: (mutationList, done) => {
		const row = checkFor(mutationList).codeListStructureRowFor({ optionSetRowList: GOOD_OPTION_SET_ROWS, optionValueRowList: [GOOD_OPTION_VALUE_ROWS[0], { ...GOOD_OPTION_VALUE_ROWS[1], oneOptionSetValueCount: 4 }], sourceCodeListCensusByStandard: SOURCE_CENSUS });
		done({ pass: row.verdict === 'fail' && /HUBTOY: 1 of 5 option value\(s\) lack exactly one owning option set/.test(row.detail), detail: row.detail });
	},
	f_sourceCensusMismatchFails: (mutationList, done) => {
		const check = checkFor(mutationList);
		const goodRow = check.codeListStructureRowFor({ optionSetRowList: GOOD_OPTION_SET_ROWS, optionValueRowList: GOOD_OPTION_VALUE_ROWS, sourceCodeListCensusByStandard: SOURCE_CENSUS });
		const badRow = check.codeListStructureRowFor({ optionSetRowList: GOOD_OPTION_SET_ROWS, optionValueRowList: GOOD_OPTION_VALUE_ROWS, sourceCodeListCensusByStandard: { PESCTOY: { ...SOURCE_CENSUS.PESCTOY, optionValueCount: 31 } } });
		done({ pass: goodRow.verdict === 'pass' && /1 standard\(s\) equal their frozen source census/.test(goodRow.detail) && badRow.verdict === 'fail' && /PESCTOY: option sets 3 \/ values 30 in the graph, 3 \/ 31 in the source census \(forges\/pesctoy\/lib\/releaseCensus.json\)/.test(badRow.detail), detail: `${goodRow.detail} | ${badRow.detail}` });
	},
	g_uncomparedStandardNamed: (mutationList, done) => {
		const row = checkFor(mutationList).codeListStructureRowFor({ optionSetRowList: GOOD_OPTION_SET_ROWS, optionValueRowList: GOOD_OPTION_VALUE_ROWS, sourceCodeListCensusByStandard: SOURCE_CENSUS });
		done({ pass: /not compared to a source census: HUBTOY/.test(row.detail) && row.measuredByStandard.HUBTOY.emptyOptionSetCount === 1, detail: row.detail });
	},
	h_rootOwnershipIsAVerdict: (mutationList, done) => {
		const check = checkFor(mutationList);
		const cleanRow = check.rootOwnershipRowFor({ rootRoleRowList: [{ standardName: 'SIFTOY', role: 'DmeProperty', contentNodeCount: 5, reachedNodeCount: 5 }, { standardName: 'PESCTOY', role: 'DmeOptionSet', contentNodeCount: 10, reachedNodeCount: 10 }] });
		// the red twin of R2: ONE orphan planted in PESCTOY
		const orphanRow = check.rootOwnershipRowFor({ rootRoleRowList: [{ standardName: 'SIFTOY', role: 'DmeProperty', contentNodeCount: 5, reachedNodeCount: 5 }, { standardName: 'PESCTOY', role: 'DmeOptionSet', contentNodeCount: 11, reachedNodeCount: 10 }], unreachedStableIdListByStandard: { PESCTOY: ['pesctoy:codeList/plantedOrphan'] } });
		done({ pass: cleanRow.verdict === 'pass' && orphanRow.verdict === 'fail' && /PESCTOY: 1 of 11 content node\(s\) unreached from its root \(DmeOptionSet 1\): pesctoy:codeList\/plantedOrphan/.test(orphanRow.detail) && !/SIFTOY:/.test(orphanRow.detail), detail: `${cleanRow.verdict}: ${cleanRow.detail} || ${orphanRow.verdict}: ${orphanRow.detail}` });
	},
	j_orphansAreTheUnreachedStableIds: (mutationList, done) => {
		const orphanList = checkFor(mutationList).unreachedStableIdListFor({ reachedStableIdList: ['t:b', 't:a', 't:d'], contentStableIdList: ['t:d', 't:c', 't:a', 't:e', 't:b'] });
		done({ pass: JSON.stringify(orphanList) === JSON.stringify(['t:c', 't:e']), detail: JSON.stringify(orphanList) });
	},
	k_dmeTextFieldIsAVerdict: (mutationList, done) => {
		const check = checkFor(mutationList);
		const CEDS_ROW = { standardName: 'CEDS', declarationNodeCount: 2726, describedDeclarationCount: 2725, sourceTextWithoutDmeTextCount: 0 };
		const goldRow = check.dmeTextFieldRowFor({ dmeTextRowList: [CEDS_ROW, { standardName: 'PESC-CollegeTranscript-1.8.0', declarationNodeCount: 1476, describedDeclarationCount: 0, sourceTextWithoutDmeTextCount: 1452 }] });
		const oneLeftRow = check.dmeTextFieldRowFor({ dmeTextRowList: [CEDS_ROW, { standardName: 'PESCTOY', declarationNodeCount: 10, describedDeclarationCount: 9, sourceTextWithoutDmeTextCount: 1 }] });
		const silentRow = check.dmeTextFieldRowFor({ dmeTextRowList: [CEDS_ROW, { standardName: 'SILENTTOY', declarationNodeCount: 10, describedDeclarationCount: 0, sourceTextWithoutDmeTextCount: 0 }] });
		const fixedRow = check.dmeTextFieldRowFor({ dmeTextRowList: [CEDS_ROW, { standardName: 'PESC-CollegeTranscript-1.8.0', declarationNodeCount: 1476, describedDeclarationCount: 1452, sourceTextWithoutDmeTextCount: 0 }] });
		done({
			pass: goldRow.verdict === 'fail' && /PESC-CollegeTranscript-1\.8\.0: 0 of 1476 declaration node\(s\) carry description; 1452 node\(s\) carry documentation without description/.test(goldRow.detail) && !/CEDS:/.test(goldRow.detail)
				&& oneLeftRow.verdict === 'fail' && /PESCTOY: 9 of 10/.test(oneLeftRow.detail)
				&& silentRow.verdict === 'fail' && /SILENTTOY: 0 of 10/.test(silentRow.detail)
				&& fixedRow.verdict === 'pass',
			detail: `${goldRow.verdict}: ${goldRow.detail} || ${oneLeftRow.verdict} || ${silentRow.verdict} || ${fixedRow.verdict}: ${fixedRow.detail}`,
		});
	},
	l_fulltextIndexIsAVerdict: (mutationList, done) => {
		const check = checkFor(mutationList);
		const DECLARED_INDEX_ROW = { name: 'DEV_toy_fulltext', entityType: 'NODE', labelsOrTypes: ['ForgedNode'], properties: vocabulary.fulltextIndexDeclaration().propertyNameList.slice(), analyzer: vocabulary.fulltextIndexDeclaration().analyzer };
		const COVERED_ROW_LIST = [{ standardName: 'CEDS', role: 'HubReference', searchedNodeCount: 94602, uncoveredNodeCount: 0 }, { standardName: 'PESC-AcademicEportfolio-1.0.0', role: 'DmeClass', searchedNodeCount: 210, uncoveredNodeCount: 0 }];
		const goldRow = check.fulltextIndexRowFor({ fulltextIndexRowList: [], fulltextCoverageRowList: COVERED_ROW_LIST });
		const declaredRow = check.fulltextIndexRowFor({ fulltextIndexRowList: [DECLARED_INDEX_ROW], fulltextCoverageRowList: COVERED_ROW_LIST });
		const shapeRow = check.fulltextIndexRowFor({ fulltextIndexRowList: [{ ...DECLARED_INDEX_ROW, properties: ['name', 'description', 'searchText'] }], fulltextCoverageRowList: COVERED_ROW_LIST });
		const secondRow = check.fulltextIndexRowFor({ fulltextIndexRowList: [DECLARED_INDEX_ROW, { ...DECLARED_INDEX_ROW, name: 'other_fulltext' }], fulltextCoverageRowList: COVERED_ROW_LIST });
		const suffixRow = check.fulltextIndexRowFor({ fulltextIndexRowList: [{ ...DECLARED_INDEX_ROW, name: 'DEV_toy_text' }], fulltextCoverageRowList: COVERED_ROW_LIST });
		const vectorlessRow = check.fulltextIndexRowFor({ fulltextIndexRowList: [], fulltextCoverageRowList: [] });
		const gapRow = check.fulltextIndexRowFor({ fulltextIndexRowList: [DECLARED_INDEX_ROW], fulltextCoverageRowList: [COVERED_ROW_LIST[0], { ...COVERED_ROW_LIST[1], uncoveredNodeCount: 101 }] });
		done({
			pass: goldRow.verdict === 'fail' && /the keyword \(BM25\) leg is absent: 0 FULLTEXT index\(es\)/.test(goldRow.detail)
				&& declaredRow.verdict === 'pass' && /every one of the 94812 node\(s\) the embedding vector index searches carries a fulltext property/.test(declaredRow.detail)
				&& shapeRow.verdict === 'fail' && /is NODE :ForgedNode\(name, description, searchText\) analyzer/.test(shapeRow.detail)
				&& secondRow.verdict === 'fail' && /2 FULLTEXT index\(es\)/.test(secondRow.detail)
				&& suffixRow.verdict === 'fail' && /'DEV_toy_text' is not named <graph>_fulltext/.test(suffixRow.detail)
				&& gapRow.verdict === 'pass' && /GAP \(reported, not failed\): 101 of 94812 vector-searched node\(s\) carry none of name\/description, so only the vector leg can find them — PESC-AcademicEportfolio-1\.0\.0 DmeClass 101\/210/.test(gapRow.detail)
				&& gapRow.measured.uncoveredNodeCountByStandardAndRole['PESC-AcademicEportfolio-1.0.0 DmeClass'] === 101
				&& vectorlessRow.verdict === 'pass' && /this graph carries no vectors, so it has no search leg of either kind/.test(vectorlessRow.detail),
			detail: [goldRow, declaredRow, shapeRow, secondRow, suffixRow, gapRow, vectorlessRow].map((oneRow) => `${oneRow.verdict}: ${oneRow.detail}`).join(' || ').slice(0, 900),
		});
	},
	i_absentCensusRefusedByName: (mutationList, done) => {
		const scratchTreeRootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'graphStructureCheck-'));
		fs.mkdirSync(path.join(scratchTreeRootPath, 'forges', 'pesctoy', 'lib'), { recursive: true });
		fs.writeFileSync(path.join(scratchTreeRootPath, 'forges', 'pesctoy', 'lib', 'releaseCensus.json'), JSON.stringify({ census: { namedCodeListCount: 2, anonymousCodeListCount: 1, codeCount: 30 } }));
		const check = checkFor(mutationList);
		const presentRead = check.sourceCodeListCensusFor({ treeRootPath: scratchTreeRootPath, standardDefinitionRowList: [{ sourceKey: 'PESCTOY', standardKey: 'pesctoy', standardFamily: 'PESC' }, { sourceKey: 'HUBTOY', standardKey: 'hubtoy', standardFamily: 'HUBTOY' }] });
		const absentRead = check.sourceCodeListCensusFor({ treeRootPath: scratchTreeRootPath, standardDefinitionRowList: [{ sourceKey: 'PESCGONE', standardKey: 'pescgone', standardFamily: 'PESC' }] });
		// ⟪guardFixes Build 1a, R12-B10⟫ a census file that does not parse is refused by name, not thrown
		fs.mkdirSync(path.join(scratchTreeRootPath, 'forges', 'pescbroken', 'lib'), { recursive: true });
		fs.writeFileSync(path.join(scratchTreeRootPath, 'forges', 'pescbroken', 'lib', 'releaseCensus.json'), '{ "census": { not json');
		let brokenRead;
		let brokenThrowText = '';
		try { brokenRead = check.sourceCodeListCensusFor({ treeRootPath: scratchTreeRootPath, standardDefinitionRowList: [{ sourceKey: 'PESCBROKEN', standardKey: 'pescbroken', standardFamily: 'PESC' }] }); } catch (readError) { brokenThrowText = readError.message; }
		fs.rmSync(scratchTreeRootPath, { recursive: true, force: true });
		const brokenRefused = !brokenThrowText && !!brokenRead && /PESCBROKEN: .*pescbroken.*releaseCensus\.json does not parse/.test(brokenRead.refusal);
		done({ pass: presentRead.refusal === '' && presentRead.sourceCodeListCensusByStandard.PESCTOY.optionSetCount === 3 && presentRead.sourceCodeListCensusByStandard.PESCTOY.optionValueCount === 30 && !presentRead.sourceCodeListCensusByStandard.HUBTOY && /PESCGONE: family PESC declares a source census at .*pescgone.*, which is absent/.test(absentRead.refusal) && brokenRefused, detail: `${JSON.stringify(presentRead.sourceCodeListCensusByStandard)} | ${absentRead.refusal || 'not refused'} | broken: ${brokenThrowText ? `THREW ${brokenThrowText}` : (brokenRead.refusal || 'not refused')}` });
	},
	// ⟪guardFixes Build 1b, R12-B6⟫ an absent rule section refuses the module by name (was: spread into {}, and the instance
	// check ran over no declared suffix)
	// ⟪guardFixes Build 5b, F-10⟫ ownershipRule is a VERDICT over the two grouped reads: rows as Cypher answers them (one group split
	// in two, its edge-type list in another order) merge and pass; a use of an undeclared shape fails naming the first child and
	// source; the check is refused by name without the bundles' declarations
	m_ownershipRuleIsAVerdict: (mutationList, done) => {
		const check = checkFor(mutationList);
		const declarationLoad = { refusal: '', declarationByStandardName: { TOY: { kitName: 'toyKit', familyStandardNameList: [], rootFiledWithoutEdgeRoleList: [], shareableShapeList: [], containmentShapeList: [{ parentRole: 'DmeStandardRoot', edgeType: 'HAS_CLASS', childRole: 'DmeClass', why: 'toy' }, { parentRole: 'DmeClass', edgeType: 'HAS_PROPERTY', childRole: 'DmeProperty', why: 'toy' }] } } };
		const BASE_MARKS = { standardLayerLabelled: false, standardBaseLabelled: true, layerKey: null, layerVersion: null };
		const filingRowList = [
			{ childStandardName: 'TOY', childRole: 'DmeStandardRoot', filingState: 'parentIdAbsent', parentStandardName: null, parentRole: null, parentEdgeTypeList: [], ...BASE_MARKS, nodeCount: 1, firstStableId: 't:root' },
			{ childStandardName: 'TOY', childRole: 'DmeClass', filingState: 'parentIdResolved', parentStandardName: 'TOY', parentRole: 'DmeStandardRoot', parentEdgeTypeList: ['HAS_CLASS'], ...BASE_MARKS, nodeCount: 2, firstStableId: 't:C1' },
			{ childStandardName: 'TOY', childRole: 'DmeProperty', filingState: 'parentIdResolved', parentStandardName: 'TOY', parentRole: 'DmeClass', parentEdgeTypeList: ['HAS_PROPERTY'], ...BASE_MARKS, nodeCount: 3, firstStableId: 't:C1/p2' },
			{ childStandardName: 'TOY', childRole: 'DmeProperty', filingState: 'parentIdResolved', parentStandardName: 'TOY', parentRole: 'DmeClass', parentEdgeTypeList: ['HAS_PROPERTY'], ...BASE_MARKS, nodeCount: 1, firstStableId: 't:C1/p1' },
		];
		const cleanRow = check.ownershipRuleCheckRowFor({ filingRowList, useRowList: [], ownershipDeclarationLoad: declarationLoad });
		const useRow = check.ownershipRuleCheckRowFor({ filingRowList, useRowList: [{ childStandardName: 'TOY', childRole: 'DmeProperty', sourceStandardName: 'TOY', sourceRole: 'DmeClass', edgeType: 'HAS_PROPERTY', edgeCount: 2, firstChildStableId: 't:C1/p1', firstSourceStableId: 't:C2' }], ownershipDeclarationLoad: declarationLoad });
		check.runGraphStructureCheck({ session: { run: () => Promise.resolve({ records: [] }) }, checkNameList: ['ownershipRule'], sourceCodeListCensusByStandard: {} }, (refusalText) => {
			const pass = cleanRow.verdict === 'pass' && cleanRow.measuredByStandard.TOY.containmentCountByShape['DmeClass-HAS_PROPERTY->DmeProperty'] === 4
				&& useRow.verdict === 'fail' && /TOY: R4 — 2 HAS_PROPERTY edge\(s\) from a DmeClass that is not the DmeProperty's parent[\s\S]*\(first: DmeProperty t:C1\/p1 from t:C2\)/.test(useRow.detail)
				&& /ownershipDeclarationLoad \{ declarationByStandardName, refusal \} is REQUIRED when checkNameList names ownershipRule/.test(String(refusalText));
			done({ pass, detail: `${cleanRow.verdict}: ${cleanRow.detail} | ${useRow.verdict}: ${useRow.detail} | refusal: ${refusalText || 'none'}` });
		});
	},
	l_absentRuleSectionRefused: (mutationList, done) => {
		let loadErrorText = '';
		try {
			checkFor(mutationList.concat([{ find: "const INSTANCE_OWNER_EDGE_TYPE_BY_LABEL_SUFFIX = ruleSectionOf('instanceOwnerEdgeTypeByLabelSuffix');", replace: "const INSTANCE_OWNER_EDGE_TYPE_BY_LABEL_SUFFIX = ruleSectionOf('instanceOwnerEdgeTypeByLabelSuffixMisspelled');" }]));
		} catch (loadError) {
			loadErrorText = loadError.message;
		}
		done({ pass: /carries no non-empty 'instanceOwnerEdgeTypeByLabelSuffixMisspelled' object/.test(loadErrorText), detail: loadErrorText || 'the module loaded over an absent rule section' });
	},
};
const TWIN_LIST = [
	{ conjunctRefId: 'm_ownershipRuleIsAVerdict', twinName: 'ownershipUseRowsDropped', find: '	ownershipCensus: { filingRowList: ownershipRule.groupedFilingRowListOf(filingRowList), useRowList: ownershipRule.groupedUseRowListOf(useRowList) },', replace: '	ownershipCensus: { filingRowList: ownershipRule.groupedFilingRowListOf(filingRowList), useRowList: [] },' },
	{ conjunctRefId: 'l_absentRuleSectionRefused', twinName: 'sectionSpreadSilently', find: '	if (!ruleSection || typeof ruleSection !== \'object\' || Array.isArray(ruleSection) || Object.keys(ruleSection).length === 0) {', replace: '	if (false) {' },
	{ conjunctRefId: 'i_absentCensusRefusedByName', twinName: 'censusParseUnguarded', find: '		const censusRead = parsedCensusFileFor(censusFilePath);', replace: "		const censusRead = { parsedCensus: JSON.parse(fs.readFileSync(censusFilePath, 'utf8')) };" },
	{ conjunctRefId: 'b_ownerOrDeclarationShortFails', twinName: 'ownerRuleIgnored', find: '		if (oneRow.oneOwnerInstanceCount !== oneRow.instanceCount) {', replace: '		if (false) {' },
	{ conjunctRefId: 'c_declarationOwnMatchEdgeFails', twinName: 'ownMatchEdgeIgnored', find: '		if (oneRow.declarationWithOwnMatchEdgeCount > 0) {', replace: '		if (false) {' },
	{ conjunctRefId: 'd_unknownLabelSuffixFailsByName', twinName: 'suffixGuessed', find: '		if (suffixList.length !== 1) {', replace: '		if (false) {' },
	{ conjunctRefId: 'e_valueWithoutOneSetFails', twinName: 'valueOwnershipIgnored', find: '		if (oneRow.oneOptionSetValueCount !== oneRow.optionValueCount) {', replace: '		if (false) {' },
	{ conjunctRefId: 'f_sourceCensusMismatchFails', twinName: 'censusMismatchIgnored', find: '		if (measured.optionSetCount !== sourceCensus.optionSetCount || measured.optionValueCount !== sourceCensus.optionValueCount) {', replace: '		if (false) {' },
	{ conjunctRefId: 'g_uncomparedStandardNamed', twinName: 'uncomparedHidden', find: "${uncomparedList.length ? `; not compared to a source census: ${uncomparedList.join(', ')}` : ''}", replace: '' },
	{ conjunctRefId: 'h_rootOwnershipIsAVerdict', twinName: 'orphanIgnored', find: "		.filter((standardName) => measuredByStandard[standardName].unreachedNodeCount > 0)", replace: '		.filter((standardName) => false)' },
	{ conjunctRefId: 'h_rootOwnershipIsAVerdict', twinName: 'orphanNotNamed', find: "			const orphanList = orphanListByStandard[standardName] || [];", replace: '			const orphanList = [];' },
	{ conjunctRefId: 'j_orphansAreTheUnreachedStableIds', twinName: 'reachedListIgnored', find: '	const reachedStableIdSet = new Set(reachedStableIdList);', replace: '	const reachedStableIdSet = new Set([]);' },
	{ conjunctRefId: 'k_dmeTextFieldIsAVerdict', twinName: 'undescribedStandardIgnored', find: '.filter((oneRow) => (oneRow.declarationNodeCount > 0 && oneRow.describedDeclarationCount === 0) || oneRow.sourceTextWithoutDmeTextCount > 0)', replace: '.filter((oneRow) => oneRow.sourceTextWithoutDmeTextCount > 0)' },
	{ conjunctRefId: 'k_dmeTextFieldIsAVerdict', twinName: 'sourceTextOnlyIgnored', find: '.filter((oneRow) => (oneRow.declarationNodeCount > 0 && oneRow.describedDeclarationCount === 0) || oneRow.sourceTextWithoutDmeTextCount > 0)', replace: '.filter((oneRow) => oneRow.declarationNodeCount > 0 && oneRow.describedDeclarationCount === 0)' },
	{ conjunctRefId: 'l_fulltextIndexIsAVerdict', twinName: 'fulltextAbsenceIgnored', find: '	if (fulltextIndexRowList.length !== 1) {', replace: '	if (fulltextIndexRowList.length > 1) {' },
	{ conjunctRefId: 'l_fulltextIndexIsAVerdict', twinName: 'fulltextShapeIgnored', find: "		if (oneRow.entityType !== 'NODE' || indexTextOf(oneRow) !== declaredText) {", replace: '		if (false) {' },
	{ conjunctRefId: 'l_fulltextIndexIsAVerdict', twinName: 'fulltextSuffixIgnored', find: '		if (!`${oneRow.name}`.endsWith(declaration.indexNameSuffix)) {', replace: '		if (false) {' },
	{ conjunctRefId: 'l_fulltextIndexIsAVerdict', twinName: 'vectorlessGraphFailed', find: '	if (searchedNodeTotal === 0 && fulltextIndexRowList.length === 0) {', replace: '	if (false) {' },
	{ conjunctRefId: 'l_fulltextIndexIsAVerdict', twinName: 'fulltextGapUnnamed', find: '	const uncoveredRowList = fulltextCoverageRowList.filter((oneRow) => oneRow.uncoveredNodeCount > 0);', replace: '	const uncoveredRowList = [];' },
	{ conjunctRefId: 'i_absentCensusRefusedByName', twinName: 'absentCensusSkipped', find: "			refusalList.push(`${sourceKey}: family ${standardFamily} declares a source census at ${censusFilePath}, which is absent`);", replace: '' },
];

const refIdList = Object.keys(conjunctJudgeByRefId);
const runSequence = (stepList, whenDone) => {
	const nextStep = (stepIndex) => (stepIndex >= stepList.length ? whenDone() : stepList[stepIndex](() => nextStep(stepIndex + 1)));
	nextStep(0);
};
harness.section('BASELINE — the real check passes every conjunct');
runSequence(
	refIdList.map((oneRefId) => (stepDone) => conjunctJudgeByRefId[oneRefId]([], (verdict) => { harness.ok(`${oneRefId} PASS`, verdict.pass, verdict.detail); stepDone(); })),
	() => {
		harness.section('THE TWIN SWEEP — each twin OBSERVED RED under a module double (in memory)');
		runSequence(
			TWIN_LIST.map((oneTwin) => (stepDone) =>
				conjunctJudgeByRefId[oneTwin.conjunctRefId]([{ find: oneTwin.find, replace: oneTwin.replace }], (verdict) => {
					harness.ok(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !verdict.pass, verdict.detail);
					harness.note(`RED-OBSERVED ${oneTwin.conjunctRefId} twin='${oneTwin.twinName}' → ${verdict.pass ? 'STILL PASSING' : 'FAIL'}: ${verdict.detail}`);
					stepDone();
				})),
			() => harness.report(),
		);
	},
);
