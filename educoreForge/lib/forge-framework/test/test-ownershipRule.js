#!/usr/bin/env node
'use strict';

// test-ownershipRule.js — the ownership rule (guardFixes Build 5b, F-10, D16 "declare and check"), R1 to R4 of
// pass2/T2-ownershipInvariant-forRuling.md, judged in memory over a toy graph and a toy declaration (no forge, no Docker).
//
// PROVES:
//   (a) the untouched toy graph passes, and its measured counts are the shapes it holds
//   (b) a harmless reordering (nodes and edges reversed) gives the same census and passes
//   (c) the planted fault of pass 1 (every HAS_PROPERTY edge given the next edge's target) fails, naming a Property whose
//       edge arrives from a Class that is not its parent (R4) and the Property its parent no longer reaches (R2)
//   (d) a node whose parent has no edge to it, and no R3 declaration, fails (R2); the same node in a declared root-filed
//       role passes; an undeclared root-filed role fails
//   (e) two edges from the parent to one child fail (R2)
//   (f) an undeclared use fails (R4); a declared shareable use passes
//   (g) R1: a node without parentId, a parentId naming no node, a parent in another standard, a root with a parentId: each fails
//   (h) rider 2: a use from another standard passes only when the row says acrossStandardsInFamily AND the declared family
//       names both standards
//   (i) a standard with no declaration fails by name; a declaration load refusal fails the row naming it; an empty census
//       fails (nothing judged is never a pass)
//   (j) a parent edge of a shape the declaration does not list fails (R2)
//   (k) the grouping is canonical: per-node rows and pre-grouped rows (unsorted edge-type lists, split groups) give the
//       same census, so the in-memory producer and the Cypher producer judge alike
//   (m) the layer scope (STAID_HYACINTH ruling, 2026-12-01): a layer block's nodes (StandardLayer, not StandardBase, a layer
//       role, a layerKey) are not judged and are COUNTED per standard and block in the row; a StandardLayer node from a forge
//       block (it also carries StandardBase), a forge-labelled node in a layer role, and a forge role labelled StandardLayer
//       each FAIL by name
//   (l) a malformed declaration is refused by name (absent, extra or mistyped members; a role outside DME_ROLES; a row
//       without why; a shareable edge type that is no containment edge type; the framework's own row repeated; a repeated
//       row; a family of one; acrossStandardsInFamily with no family); declarationsFor refuses an absent file, a file
//       that does not parse and a root with no standardKey, by name
// RED TWINS (in memory, module double over ownershipRule.js): each rule's refusal removed -> its conjunct observed red.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the ownership rule (R1 to R4), declared and checked, in memory
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise (also when the suite never reached its report).
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadWithMutations } = require('./testSupport/moduleDouble');

const RULE_PATH = path.join(__dirname, '..', 'ownershipRule.js');
const ruleFor = (mutationList) => (mutationList.length === 0 ? require(RULE_PATH) : loadWithMutations({ modulePath: RULE_PATH, mutationList: mutationList.map((oneMutation) => ({ modulePath: RULE_PATH, ...oneMutation })) }));

// a dropped callback must not exit 0: the report sets reportReached
const suiteState = { reportReached: false };
process.on('exit', (exitCode) => {
	if (!suiteState.reportReached && exitCode === 0) {
		process.stdout.write(`${moduleName}: FAIL — the suite ended without reaching its report (a dropped callback)\n`);
		process.exitCode = 1;
	}
});

// ---------------------------------------------------------------------------------------------------------------------
// the toy: one standard TOY. root R; Classes C1 (p1, p2) and C2 (p3, p4); S1 a single-use set under p1; S2 a shared set
// filed under the root WITH NO EDGE, used by p2 and p3; one value per set; one embed text under the root
// ---------------------------------------------------------------------------------------------------------------------
const toyNode = (stableId, role, parentId, standardName = 'TOY') => ({ stableId, standardName, role, parentId, labelList: ['ForgedNode', 'StandardBase'], standardKey: role === 'DmeStandardRoot' ? standardName.toLowerCase() : undefined });
// a node of a layer block: StandardLayer, a layer role, a layerKey, no parentId (the CEDS guide and textRepair layers' shape)
const layerNode = (stableId, role, labelList = ['ForgedNode', 'StandardLayer'], layerKey = 'guide') => ({ stableId, standardName: 'TOY', role, parentId: undefined, labelList, layerKey, layerVersion: '14' });
const toyEdge = (edgeType, fromStableId, toStableId) => ({ edgeType, fromStableId, toStableId });
const TOY_NODE_LIST = Object.freeze([
	toyNode('toy:root', 'DmeStandardRoot', undefined),
	toyNode('toy:C1', 'DmeClass', 'toy:root'),
	toyNode('toy:C2', 'DmeClass', 'toy:root'),
	toyNode('toy:p1', 'DmeProperty', 'toy:C1'),
	toyNode('toy:p2', 'DmeProperty', 'toy:C1'),
	toyNode('toy:p3', 'DmeProperty', 'toy:C2'),
	toyNode('toy:p4', 'DmeProperty', 'toy:C2'),
	toyNode('toy:S1', 'DmeOptionSet', 'toy:p1'),
	toyNode('toy:S2', 'DmeOptionSet', 'toy:root'),
	toyNode('toy:S1/v1', 'DmeOptionValue', 'toy:S1'),
	toyNode('toy:S2/v1', 'DmeOptionValue', 'toy:S2'),
	toyNode('toy:root/embedText/1', 'DmeEmbedText', 'toy:root'),
]);
const TOY_EDGE_LIST = Object.freeze([
	toyEdge('HAS_CLASS', 'toy:root', 'toy:C1'),
	toyEdge('HAS_CLASS', 'toy:root', 'toy:C2'),
	toyEdge('HAS_PROPERTY', 'toy:C1', 'toy:p1'),
	toyEdge('HAS_PROPERTY', 'toy:C1', 'toy:p2'),
	toyEdge('HAS_PROPERTY', 'toy:C2', 'toy:p3'),
	toyEdge('HAS_PROPERTY', 'toy:C2', 'toy:p4'),
	toyEdge('HAS_OPTION_SET', 'toy:p1', 'toy:S1'),
	toyEdge('HAS_OPTION_SET', 'toy:p2', 'toy:S2'),
	toyEdge('HAS_OPTION_SET', 'toy:p3', 'toy:S2'),
	toyEdge('HAS_VALUE', 'toy:S1', 'toy:S1/v1'),
	toyEdge('HAS_VALUE', 'toy:S2', 'toy:S2/v1'),
	toyEdge('EMBEDS_TEXT_OF', 'toy:root/embedText/1', 'toy:p1'),
	toyEdge('REFERENCES', 'toy:p4', 'toy:C1'),
]);
const shape = (parentRole, edgeType, childRole) => ({ parentRole, edgeType, childRole, why: 'toy' });
const use = (sourceRole, edgeType, childRole, acrossStandardsInFamily = false) => ({ sourceRole, edgeType, childRole, acrossStandardsInFamily, why: 'toy' });
const TOY_DECLARATION = Object.freeze({
	_note: 'toy',
	kitName: 'toyKit',
	familyStandardNameList: [],
	containmentShapeList: [shape('DmeStandardRoot', 'HAS_CLASS', 'DmeClass'), shape('DmeClass', 'HAS_PROPERTY', 'DmeProperty'), shape('DmeProperty', 'HAS_OPTION_SET', 'DmeOptionSet'), shape('DmeOptionSet', 'HAS_VALUE', 'DmeOptionValue')],
	rootFiledWithoutEdgeRoleList: [{ childRole: 'DmeOptionSet', why: 'toy: a shared set is filed under the root' }],
	shareableShapeList: [use('DmeProperty', 'HAS_OPTION_SET', 'DmeOptionSet')],
});

const judge = ({ rule, nodeList = TOY_NODE_LIST, edgeList = TOY_EDGE_LIST, declarationByStandardName = { TOY: TOY_DECLARATION }, declarationRefusal = '' }) => {
	const census = rule.ownershipCensusFromGraph({ nodeList, edgeList, containmentEdgeTypeList: rule.containmentEdgeTypeListOf(declarationByStandardName) });
	return { census, row: rule.ownershipRuleRowFor({ ownershipCensus: census, declarationByStandardName, declarationRefusal }) };
};
const withEdgeList = (transform) => transform(TOY_EDGE_LIST.slice());
const rowText = (row) => `${row.verdict}: ${row.detail}`;

const conjunctJudgeByRefId = {
	a_untouchedGraphPasses: (mutationList, done) => {
		const { row } = judge({ rule: ruleFor(mutationList) });
		const measured = row.measuredByStandard.TOY || {};
		const countsHold = JSON.stringify(measured.rootFiledWithoutEdgeCountByRole) === JSON.stringify({ DmeEmbedText: 1, DmeOptionSet: 1 })
			&& JSON.stringify(measured.useEdgeCountByShape) === JSON.stringify({ 'DmeProperty-HAS_OPTION_SET->DmeOptionSet': 2 })
			&& measured.containmentCountByShape['DmeClass-HAS_PROPERTY->DmeProperty'] === 4 && measured.nodeCount === 12;
		done({ pass: row.verdict === 'pass' && row.checkName === 'ownershipRule' && countsHold, detail: `${rowText(row)} ${JSON.stringify(measured)}` });
	},
	b_harmlessReorderingPasses: (mutationList, done) => {
		const rule = ruleFor(mutationList);
		const plain = judge({ rule });
		const reordered = judge({ rule, nodeList: TOY_NODE_LIST.slice().reverse(), edgeList: TOY_EDGE_LIST.slice().reverse() });
		done({ pass: reordered.row.verdict === 'pass' && JSON.stringify(plain.census) === JSON.stringify(reordered.census), detail: rowText(reordered.row) });
	},
	c_repointedPropertyEdgesFail: (mutationList, done) => {
		// pass 1's fault (scratch/faultBuild/F10-plantedFault.patch): rotate the targets of every HAS_PROPERTY edge by one
		const edgeList = withEdgeList((edgeList) => {
			const ownershipEdgeList = edgeList.filter((oneEdge) => oneEdge.edgeType === 'HAS_PROPERTY');
			return edgeList.map((oneEdge) => {
				const ownershipIndex = ownershipEdgeList.indexOf(oneEdge);
				return ownershipIndex === -1 ? oneEdge : { ...oneEdge, toStableId: ownershipEdgeList[(ownershipIndex + 1) % ownershipEdgeList.length].toStableId };
			});
		});
		const { row } = judge({ rule: ruleFor(mutationList), edgeList });
		const namesUse = /R4 — 2 HAS_PROPERTY edge\(s\) from a DmeClass that is not the DmeProperty's parent: a use of DmeClass-HAS_PROPERTY->DmeProperty the declaration does not list shareable \(first: DmeProperty toy:p1 from toy:C2\)/.test(row.detail);
		const namesLostEdge = /R2 — 2 DmeProperty node\(s\) are filed under a DmeClass that has no edge to them \(first: toy:p1\)/.test(row.detail);
		done({ pass: row.verdict === 'fail' && namesUse && namesLostEdge, detail: rowText(row) });
	},
	d_parentWithoutEdgeFailsUnlessRootFiled: (mutationList, done) => {
		const rule = ruleFor(mutationList);
		const lostClassEdge = judge({ rule, edgeList: TOY_EDGE_LIST.filter((oneEdge) => !(oneEdge.edgeType === 'HAS_PROPERTY' && oneEdge.toStableId === 'toy:p4')) }).row;
		const rootFiledUndeclared = judge({ rule, declarationByStandardName: { TOY: { ...TOY_DECLARATION, rootFiledWithoutEdgeRoleList: [] } } }).row;
		const lostRootEdge = judge({ rule, edgeList: TOY_EDGE_LIST.filter((oneEdge) => oneEdge.toStableId !== 'toy:C2' || oneEdge.edgeType !== 'HAS_CLASS') }).row;
		const pass = lostClassEdge.verdict === 'fail' && /R2 — 1 DmeProperty node\(s\) are filed under a DmeClass that has no edge to them \(first: toy:p4\)/.test(lostClassEdge.detail)
			&& rootFiledUndeclared.verdict === 'fail' && /R2 — 1 DmeOptionSet node\(s\) are filed under a DmeStandardRoot that has no edge to them, and the role is not declared filed under the root without an edge \(R3\) \(first: toy:S2\)/.test(rootFiledUndeclared.detail)
			&& lostRootEdge.verdict === 'fail' && /DmeClass node\(s\) are filed under a DmeStandardRoot that has no edge to them, and the role is not declared/.test(lostRootEdge.detail);
		done({ pass, detail: [lostClassEdge, rootFiledUndeclared, lostRootEdge].map(rowText).join(' || ') });
	},
	e_twoParentEdgesFail: (mutationList, done) => {
		const { row } = judge({ rule: ruleFor(mutationList), edgeList: TOY_EDGE_LIST.concat([toyEdge('HAS_PROPERTY', 'toy:C1', 'toy:p2')]) });
		done({ pass: row.verdict === 'fail' && /R2 — 1 DmeProperty node\(s\) have 2 edges from their DmeClass parent \(HAS_PROPERTY, HAS_PROPERTY\); a parent has exactly one \(first: toy:p2\)/.test(row.detail), detail: rowText(row) });
	},
	f_undeclaredUseFails: (mutationList, done) => {
		const rule = ruleFor(mutationList);
		const undeclared = judge({ rule, edgeList: TOY_EDGE_LIST.concat([toyEdge('HAS_PROPERTY', 'toy:C2', 'toy:p1')]) }).row;
		const declared = judge({ rule, edgeList: TOY_EDGE_LIST.concat([toyEdge('HAS_OPTION_SET', 'toy:p4', 'toy:S1')]) }).row;
		done({ pass: undeclared.verdict === 'fail' && /R4 — 1 HAS_PROPERTY edge\(s\) from a DmeClass that is not the DmeProperty's parent: a use of DmeClass-HAS_PROPERTY->DmeProperty the declaration does not list shareable \(first: DmeProperty toy:p1 from toy:C2\)/.test(undeclared.detail) && declared.verdict === 'pass' && declared.measuredByStandard.TOY.useEdgeCountByShape['DmeProperty-HAS_OPTION_SET->DmeOptionSet'] === 3, detail: `${rowText(undeclared)} || ${rowText(declared)}` });
	},
	g_filingRuleR1: (mutationList, done) => {
		const rule = ruleFor(mutationList);
		const replaceNode = (stableId, replacement) => TOY_NODE_LIST.map((oneNode) => (oneNode.stableId === stableId ? { ...oneNode, ...replacement } : oneNode));
		const otherRoot = toyNode('oth:root', 'DmeStandardRoot', undefined, 'OTH');
		const otherDeclarationByStandardName = { TOY: TOY_DECLARATION, OTH: { ...TOY_DECLARATION, rootFiledWithoutEdgeRoleList: [] } };
		const caseList = [
			{ label: 'no parentId', row: judge({ rule, nodeList: replaceNode('toy:p4', { parentId: undefined }) }).row, pattern: /R1 — 1 DmeProperty node\(s\) carry no parentId \(first: toy:p4\)/ },
			{ label: 'parentId names no node', row: judge({ rule, nodeList: replaceNode('toy:p4', { parentId: 'toy:nowhere' }) }).row, pattern: /R1 — 1 DmeProperty node\(s\) carry a parentId that names no forged node \(first: toy:p4\)/ },
			{ label: 'parent in another standard', row: judge({ rule, nodeList: TOY_NODE_LIST.concat([otherRoot, toyNode('oth:C9', 'DmeClass', 'toy:root', 'OTH')]), edgeList: TOY_EDGE_LIST.concat([toyEdge('HAS_CLASS', 'toy:root', 'oth:C9')]), declarationByStandardName: otherDeclarationByStandardName }).row, pattern: /OTH: R1 — 1 DmeClass node\(s\) are filed under a DmeStandardRoot of another standard, TOY \(first: oth:C9\)/ },
			{ label: 'root with a parentId', row: judge({ rule, nodeList: replaceNode('toy:root', { parentId: 'toy:C1' }) }).row, pattern: /R1 — 1 DmeStandardRoot node\(s\) that are roots carry a parentId \(first: toy:root\)/ },
		];
		const missList = caseList.filter((oneCase) => !(oneCase.row.verdict === 'fail' && oneCase.pattern.test(oneCase.row.detail)));
		done({ pass: missList.length === 0, detail: missList.map((oneCase) => `${oneCase.label}: ${rowText(oneCase.row)}`).join(' || ') || 'four R1 faults each refused by name' });
	},
	h_crossStandardUseNeedsDeclaredFamily: (mutationList, done) => {
		const rule = ruleFor(mutationList);
		const memberNodeList = TOY_NODE_LIST.concat([toyNode('mem:root', 'DmeStandardRoot', undefined, 'MEM'), toyNode('mem:C1', 'DmeClass', 'mem:root', 'MEM')]);
		const memberEdgeList = TOY_EDGE_LIST.concat([toyEdge('HAS_CLASS', 'mem:root', 'mem:C1'), toyEdge('HAS_PROPERTY', 'mem:C1', 'toy:p1')]);
		const memberDeclaration = { ...TOY_DECLARATION, rootFiledWithoutEdgeRoleList: [] };
		const familyDeclaration = (acrossStandardsInFamily, familyStandardNameList) => ({ ...TOY_DECLARATION, familyStandardNameList, shareableShapeList: TOY_DECLARATION.shareableShapeList.concat([use('DmeClass', 'HAS_PROPERTY', 'DmeProperty', acrossStandardsInFamily)]) });
		const rowWith = (toyDeclaration) => judge({ rule, nodeList: memberNodeList, edgeList: memberEdgeList, declarationByStandardName: { TOY: toyDeclaration, MEM: memberDeclaration } }).row;
		const allowed = rowWith(familyDeclaration(true, ['TOY', 'MEM']));
		const notAcross = rowWith(familyDeclaration(false, ['TOY', 'MEM']));
		const otherFamily = rowWith(familyDeclaration(true, ['TOY', 'ELSEWHERE']));
		const pass = allowed.verdict === 'pass' && allowed.measuredByStandard.TOY.crossStandardUseEdgeCount === 1
			&& notAcross.verdict === 'fail' && /TOY: R4 — 1 HAS_PROPERTY edge\(s\) from a DmeClass of MEM that is not the DmeProperty's parent: a use across standards the declaration does not allow \(its family: TOY, MEM\)/.test(notAcross.detail)
			&& otherFamily.verdict === 'fail' && /a use across standards the declaration does not allow \(its family: TOY, ELSEWHERE\)/.test(otherFamily.detail);
		done({ pass, detail: [allowed, notAcross, otherFamily].map(rowText).join(' || ') });
	},
	i_undeclaredStandardAndEmptyCensusFail: (mutationList, done) => {
		const rule = ruleFor(mutationList);
		const undeclared = judge({ rule, declarationByStandardName: {} }).row;
		const empty = judge({ rule, nodeList: [], edgeList: [] }).row;
		const loadRefused = judge({ rule, declarationRefusal: 'ownershipRule: GHOST: no ownership declaration at forges/ghost/ownershipRuleDeclaration.json' }).row;
		done({ pass: undeclared.verdict === 'fail' && /TOY: no ownership declaration was loaded for this standard/.test(undeclared.detail) && empty.verdict === 'fail' && /judged nothing/.test(empty.detail)
			&& loadRefused.verdict === 'fail' && /the declarations did not all load: ownershipRule: GHOST: no ownership declaration/.test(loadRefused.detail), detail: `${rowText(undeclared)} || ${rowText(empty)} || ${rowText(loadRefused)}` });
	},
	j_undeclaredContainmentShapeFails: (mutationList, done) => {
		const nodeList = TOY_NODE_LIST.map((oneNode) => (oneNode.stableId === 'toy:C1' ? { ...oneNode, parentId: 'toy:p4' } : oneNode));
		const edgeList = TOY_EDGE_LIST.filter((oneEdge) => !(oneEdge.edgeType === 'HAS_CLASS' && oneEdge.toStableId === 'toy:C1'));
		const { row } = judge({ rule: ruleFor(mutationList), nodeList, edgeList });
		done({ pass: row.verdict === 'fail' && /R2 — 1 DmeClass node\(s\) are reached from their DmeProperty parent by REFERENCES, a containment shape DmeProperty-REFERENCES->DmeClass the declaration does not list \(first: toy:C1\)/.test(row.detail), detail: rowText(row) });
	},
	// ⟪STAID_HYACINTH ruling, 2026-12-01⟫ a layer block's nodes are outside the rule and COUNTED; the exclusion needs the whole
	// mark (StandardLayer, not StandardBase, a layer role, a layerKey), so neither half of it can hide a node
	m_layerScope: (mutationList, done) => {
		const rule = ruleFor(mutationList);
		const wellFormedLayerList = [layerNode('toy:layer/guide/', 'DmeLayerRoot'), layerNode('toy:layer/guide/concept/A', 'DmeConcept'), layerNode('toy:layer/guide/concept/B', 'DmeConcept')];
		const counted = judge({ rule, nodeList: TOY_NODE_LIST.concat(wellFormedLayerList), edgeList: TOY_EDGE_LIST.concat([toyEdge('HAS_LAYER', 'toy:root', 'toy:layer/guide/'), toyEdge('DECLARES_CONCEPT', 'toy:layer/guide/', 'toy:layer/guide/concept/A')]) }).row;
		const layerLabelOnForgeNode = judge({ rule, nodeList: TOY_NODE_LIST.concat([layerNode('toy:layer/guide/concept/C', 'DmeConcept', ['ForgedNode', 'StandardBase', 'StandardLayer'])]) }).row;
		const forgeLabelOnLayerNode = judge({ rule, nodeList: TOY_NODE_LIST.concat([layerNode('toy:layer/guide/concept/D', 'DmeConcept', ['ForgedNode', 'StandardBase'])]) }).row;
		const layerLabelOnForgeRole = judge({ rule, nodeList: TOY_NODE_LIST.map((oneNode) => (oneNode.stableId === 'toy:p4' ? { ...oneNode, labelList: ['ForgedNode', 'StandardLayer'], layerKey: 'guide', layerVersion: '14' } : oneNode)) }).row;
		const pass = counted.verdict === 'pass' && /not judged: 3 StandardLayer nodes of TOY, layer blocks guide@14 \(3\)/.test(counted.detail)
			&& layerLabelOnForgeNode.verdict === 'fail' && /LAYER SCOPE — 1 DmeConcept node\(s\) carry StandardLayer but not the whole mark of a layer-block node[\s\S]*here StandardLayer, StandardBase,[\s\S]*\(first: toy:layer\/guide\/concept\/C\)/.test(layerLabelOnForgeNode.detail)
			&& forgeLabelOnLayerNode.verdict === 'fail' && /LAYER SCOPE — 1 DmeConcept node\(s\) carry a layer role without StandardLayer[\s\S]*\(first: toy:layer\/guide\/concept\/D\)/.test(forgeLabelOnLayerNode.detail)
			&& layerLabelOnForgeRole.verdict === 'fail' && /LAYER SCOPE — 1 DmeProperty node\(s\) carry StandardLayer but not the whole mark[\s\S]*\(first: toy:p4\)/.test(layerLabelOnForgeRole.detail);
		done({ pass, detail: [counted, layerLabelOnForgeNode, forgeLabelOnLayerNode, layerLabelOnForgeRole].map(rowText).join(' || ') });
	},
	k_groupingIsCanonical: (mutationList, done) => {
		const rule = ruleFor(mutationList);
		const marks = { standardLayerLabelled: false, standardBaseLabelled: true, layerKey: null, layerVersion: null };
		const perNode = [
			{ childStandardName: 'T', childRole: 'DmeProperty', filingState: 'parentIdResolved', parentStandardName: 'T', parentRole: 'DmeClass', parentEdgeTypeList: ['REFERENCES', 'HAS_PROPERTY'], ...marks, nodeCount: 1, firstStableId: 't:b' },
			{ childStandardName: 'T', childRole: 'DmeProperty', filingState: 'parentIdResolved', parentStandardName: 'T', parentRole: 'DmeClass', parentEdgeTypeList: ['HAS_PROPERTY', 'REFERENCES'], ...marks, nodeCount: 1, firstStableId: 't:a' },
			{ childStandardName: 'T', childRole: 'DmeProperty', filingState: 'parentIdResolved', parentStandardName: 'T', parentRole: 'DmeClass', parentEdgeTypeList: ['HAS_PROPERTY'], ...marks, nodeCount: 1, firstStableId: 't:c' },
		];
		const preGrouped = [
			{ ...perNode[2], nodeCount: 1 },
			{ ...perNode[0], nodeCount: 1 },
			{ ...perNode[1], nodeCount: 1 },
		].reverse();
		const fromPerNode = rule.groupedFilingRowListOf(perNode);
		const fromPreGrouped = rule.groupedFilingRowListOf(preGrouped);
		const useRowList = [
			{ childStandardName: 'T', childRole: 'DmeOptionSet', sourceStandardName: 'T', sourceRole: 'DmeProperty', edgeType: 'HAS_OPTION_SET', edgeCount: 2, firstChildStableId: 't:s2', firstSourceStableId: 't:p9' },
			{ childStandardName: 'T', childRole: 'DmeOptionSet', sourceStandardName: 'T', sourceRole: 'DmeProperty', edgeType: 'HAS_OPTION_SET', edgeCount: 3, firstChildStableId: 't:s1', firstSourceStableId: 't:p8' },
		];
		const groupedUse = rule.groupedUseRowListOf(useRowList);
		// a filing row without its edge-type list is refused, never read as 'no edge' (no silent default for absent input)
		let listlessRefusal = '';
		try { rule.groupedFilingRowListOf([{ ...perNode[2], parentEdgeTypeList: undefined }]); } catch (groupingError) { listlessRefusal = groupingError.message; }
		const pass = JSON.stringify(fromPerNode) === JSON.stringify(fromPreGrouped) && fromPerNode.length === 2 && fromPerNode.some((oneRow) => oneRow.nodeCount === 2 && oneRow.firstStableId === 't:a' && oneRow.parentEdgeTypeList.join(',') === 'HAS_PROPERTY,REFERENCES')
			&& groupedUse.length === 1 && groupedUse[0].edgeCount === 5 && groupedUse[0].firstChildStableId === 't:s1' && groupedUse[0].firstSourceStableId === 't:p8'
			&& /groupedFilingRowListOf: a filing row for t:c carries parentEdgeTypeList undefined, not an array/.test(listlessRefusal);
		done({ pass, detail: `${JSON.stringify(fromPerNode)} | ${JSON.stringify(groupedUse)} | listless: ${listlessRefusal || 'accepted'}` });
	},
	l_malformedDeclarationRefusedByName: (mutationList, done) => {
		const rule = ruleFor(mutationList);
		const refusalOf = (declaration) => rule.declarationRefusalFor({ declaration, declarationFilePath: 'forges/toy/ownershipRuleDeclaration.json' });
		const withoutMember = (memberName) => { const copy = { ...TOY_DECLARATION }; delete copy[memberName]; return copy; };
		const caseList = [
			{ label: 'absent member', refusal: refusalOf(withoutMember('rootFiledWithoutEdgeRoleList')), pattern: /member 'rootFiledWithoutEdgeRoleList' is absent/ },
			{ label: 'extra member', refusal: refusalOf({ ...TOY_DECLARATION, defaultShapeList: [] }), pattern: /member 'defaultShapeList' is not part of the declaration/ },
			{ label: 'role outside DME_ROLES', refusal: refusalOf({ ...TOY_DECLARATION, containmentShapeList: [shape('DmeClass', 'HAS_PROPERTY', 'Property')] }), pattern: /containmentShapeList\[0\]\.childRole 'Property' is not a DME role/ },
			{ label: 'row without why', refusal: refusalOf({ ...TOY_DECLARATION, containmentShapeList: [{ ...shape('DmeClass', 'HAS_PROPERTY', 'DmeProperty'), why: ' ' }] }), pattern: /containmentShapeList\[0\]\.why is not a non-empty string/ },
			{ label: 'row with an extra member', refusal: refusalOf({ ...TOY_DECLARATION, containmentShapeList: [{ ...shape('DmeClass', 'HAS_PROPERTY', 'DmeProperty'), count: 3 }] }), pattern: /containmentShapeList\[0\] carries parentRole, edgeType, childRole, why, count/ },
			{ label: 'shareable edge type that contains nothing', refusal: refusalOf({ ...TOY_DECLARATION, shareableShapeList: [use('DmeProperty', 'REFERENCES', 'DmeClass')] }), pattern: /shareableShapeList\[0\]\.edgeType 'REFERENCES' is no containment edge type of this declaration/ },
			{ label: 'framework row repeated', refusal: refusalOf({ ...TOY_DECLARATION, rootFiledWithoutEdgeRoleList: [{ childRole: 'DmeEmbedText', why: 'x' }] }), pattern: /'DmeEmbedText' is the framework's own row/ },
			{ label: 'repeated row', refusal: refusalOf({ ...TOY_DECLARATION, shareableShapeList: [use('DmeProperty', 'HAS_OPTION_SET', 'DmeOptionSet'), use('DmeProperty', 'HAS_OPTION_SET', 'DmeOptionSet', true)] }), pattern: /shareableShapeList\[1\] repeats an earlier row/ },
			{ label: 'family of one', refusal: refusalOf({ ...TOY_DECLARATION, familyStandardNameList: ['TOY'] }), pattern: /names one standard; a family has two or more/ },
			{ label: 'across with no family', refusal: refusalOf({ ...TOY_DECLARATION, shareableShapeList: [use('DmeProperty', 'HAS_OPTION_SET', 'DmeOptionSet', true)] }), pattern: /acrossStandardsInFamily, but 'familyStandardNameList' is empty/ },
			{ label: 'acrossStandardsInFamily not a boolean', refusal: refusalOf({ ...TOY_DECLARATION, shareableShapeList: [{ ...use('DmeProperty', 'HAS_OPTION_SET', 'DmeOptionSet'), acrossStandardsInFamily: 'yes' }] }), pattern: /acrossStandardsInFamily is not a boolean/ },
		];
		const scratchTreePath = fs.mkdtempSync(path.join(os.tmpdir(), 'ownershipRuleTree-'));
		fs.mkdirSync(path.join(scratchTreePath, 'forges', 'brokentoy'), { recursive: true });
		fs.writeFileSync(path.join(scratchTreePath, 'forges', 'brokentoy', 'ownershipRuleDeclaration.json'), '{ "kitName": ');
		fs.mkdirSync(path.join(scratchTreePath, 'forges', 'goodtoy'), { recursive: true });
		fs.writeFileSync(path.join(scratchTreePath, 'forges', 'goodtoy', 'ownershipRuleDeclaration.json'), JSON.stringify(TOY_DECLARATION));
		const loaded = rule.declarationsFor({ treeRootPath: scratchTreePath, rootRowList: [{ standardName: 'ABSENT', standardKey: 'absenttoy' }, { standardName: 'BROKEN', standardKey: 'brokentoy' }, { standardName: 'NOKEY', standardKey: undefined }, { standardName: 'GOOD', standardKey: 'goodtoy' }] });
		const loaderHolds = /ABSENT: no ownership declaration at forges\/absenttoy\/ownershipRuleDeclaration\.json/.test(loaded.refusal) && /BROKEN: forges\/brokentoy\/ownershipRuleDeclaration\.json does not parse/.test(loaded.refusal)
			&& /NOKEY: its root carries standardKey undefined/.test(loaded.refusal) && Object.keys(loaded.declarationByStandardName).join(',') === 'GOOD';
		fs.rmSync(scratchTreePath, { recursive: true, force: true });
		const missList = caseList.filter((oneCase) => !oneCase.pattern.test(oneCase.refusal));
		done({ pass: missList.length === 0 && refusalOf(TOY_DECLARATION) === '' && loaderHolds, detail: `${missList.map((oneCase) => `${oneCase.label}: '${oneCase.refusal}'`).join(' || ') || 'every malformed declaration refused by name'}; loader: ${loaded.refusal}` });
	},
};

// each twin removes ONE rule's refusal from ownershipRule.js; the named conjunct must go red under it
const TWIN_LIST = [
	{ conjunctRefId: 'c_repointedPropertyEdgesFail', twinName: 'useRuleIgnored', find: '		if (!shareableRow) {', replace: '		if (false) {' },
	{ conjunctRefId: 'c_repointedPropertyEdgesFail', twinName: 'parentEdgesAnyType', find: '		if (childNode.parentId === oneEdge.fromStableId) {', replace: '		if (childNode.parentId === oneEdge.fromStableId || oneEdge.edgeType === \'HAS_PROPERTY\') {' },
	{ conjunctRefId: 'd_parentWithoutEdgeFailsUnlessRootFiled', twinName: 'edgelessParentAllowed', find: '		if (oneRow.parentEdgeTypeList.length === 0) {', replace: '		if (oneRow.parentEdgeTypeList.length === 0) { return;' },
	{ conjunctRefId: 'd_parentWithoutEdgeFailsUnlessRootFiled', twinName: 'rootFiledAnyRole', find: '			if (oneRow.parentRole === ROOT_ROLE && rootFiledRoleList.indexOf(oneRow.childRole) !== -1) {', replace: '			if (oneRow.parentRole === ROOT_ROLE) {' },
	{ conjunctRefId: 'e_twoParentEdgesFail', twinName: 'secondParentEdgeIgnored', find: '		if (oneRow.parentEdgeTypeList.length > 1) {', replace: '		if (false) {' },
	{ conjunctRefId: 'f_undeclaredUseFails', twinName: 'useRuleIgnoredForF', find: '		if (!shareableRow) {', replace: '		if (false) {' },
	{ conjunctRefId: 'g_filingRuleR1', twinName: 'crossStandardParentAllowed', find: '		if (oneRow.parentStandardName !== standardName) {', replace: '		if (false) {' },
	{ conjunctRefId: 'g_filingRuleR1', twinName: 'absentParentIdAllowed', find: '		if (oneRow.filingState === FILING_STATE.ABSENT) {', replace: '		if (false) {' },
	{ conjunctRefId: 'g_filingRuleR1', twinName: 'rootParentIdAllowed', find: '			if (oneRow.filingState !== FILING_STATE.ABSENT) {', replace: '			if (false) {' },
	{ conjunctRefId: 'h_crossStandardUseNeedsDeclaredFamily', twinName: 'familyIgnored', find: '			if (!familyHolds) {', replace: '			if (false) {' },
	{ conjunctRefId: 'i_undeclaredStandardAndEmptyCensusFail', twinName: 'undeclaredStandardPassed', find: "			findingFor(standardName, 'no ownership declaration was loaded for this standard; its nodes are not judged and the check fails');", replace: '' },
	{ conjunctRefId: 'i_undeclaredStandardAndEmptyCensusFail', twinName: 'emptyCensusPassed', find: '		verdict: findingList.length === 0 && standardNameList.length > 0 ? BUILD_ATTESTATION_VERDICT.PASS : BUILD_ATTESTATION_VERDICT.FAIL,', replace: '		verdict: findingList.length === 0 ? BUILD_ATTESTATION_VERDICT.PASS : BUILD_ATTESTATION_VERDICT.FAIL,' },
	{ conjunctRefId: 'i_undeclaredStandardAndEmptyCensusFail', twinName: 'loadRefusalDropped', find: "	const findingList = declarationRefusal === '' ? [] : [`the declarations did not all load: ${declarationRefusal}`];", replace: '	const findingList = [];' },
	{ conjunctRefId: 'j_undeclaredContainmentShapeFails', twinName: 'anyParentShapeAllowed', find: '		if (!declaredShape) {', replace: '		if (false) {' },
	{ conjunctRefId: 'm_layerScope', twinName: 'layerLabelAloneExcludes', find: "			const carriesWholeLayerMark = oneRow.standardLayerLabelled && !oneRow.standardBaseLabelled && isLayerRole && typeof oneRow.layerKey === 'string' && oneRow.layerKey !== '';", replace: '			const carriesWholeLayerMark = oneRow.standardLayerLabelled;' },
	{ conjunctRefId: 'm_layerScope', twinName: 'layerRoleAloneExcludes', find: "			const carriesWholeLayerMark = oneRow.standardLayerLabelled && !oneRow.standardBaseLabelled && isLayerRole && typeof oneRow.layerKey === 'string' && oneRow.layerKey !== '';", replace: '			const carriesWholeLayerMark = isLayerRole;' },
	{ conjunctRefId: 'm_layerScope', twinName: 'layerNodesNotCounted', find: "	const notJudgedText = notJudgedTextList.length ? `; not judged: ${notJudgedTextList.join('; ')}` : '';", replace: "	const notJudgedText = '';" },
	{ conjunctRefId: 'k_groupingIsCanonical', twinName: 'edgeTypeListUnsorted', find: '		const parentEdgeTypeList = oneRow.parentEdgeTypeList.slice().sort();', replace: '		const parentEdgeTypeList = oneRow.parentEdgeTypeList.slice();' },
	{ conjunctRefId: 'k_groupingIsCanonical', twinName: 'listlessRowReadAsNone', find: '		if (!Array.isArray(oneRow.parentEdgeTypeList)) {', replace: '		if (false) {' },
	{ conjunctRefId: 'l_malformedDeclarationRefusedByName', twinName: 'extraMemberAllowed', find: "	memberNameList.filter((oneMember) => DECLARATION_MEMBER_LIST.indexOf(oneMember) === -1).forEach((oneMember) => faultList.push(`member '${oneMember}' is not part of the declaration (${DECLARATION_MEMBER_LIST.join(', ')})`));", replace: '' },
	{ conjunctRefId: 'l_malformedDeclarationRefusedByName', twinName: 'absentFileSkipped', find: "			refusalList.push(`${standardName}: no ownership declaration at ${path.relative(treeRootPath, declarationFilePath)} (every bundle declares its containment shapes; an undeclared standard is never passed)`);", replace: '' },
];

const EXPECTED_ASSERTION_COUNT = Object.keys(conjunctJudgeByRefId).length + TWIN_LIST.length;
const assertionTally = { count: 0 };
const counted = (label, condition, detail) => {
	assertionTally.count += 1;
	harness.ok(label, condition, detail);
};
const runSequence = (stepList, whenDone) => {
	const nextStep = (stepIndex) => (stepIndex >= stepList.length ? whenDone() : stepList[stepIndex](() => nextStep(stepIndex + 1)));
	nextStep(0);
};
harness.section('BASELINE — the real rule passes every conjunct');
runSequence(
	Object.keys(conjunctJudgeByRefId).map((oneRefId) => (stepDone) => conjunctJudgeByRefId[oneRefId]([], (verdict) => { counted(`${oneRefId} PASS`, verdict.pass, verdict.detail); stepDone(); })),
	() => {
		harness.section('THE TWIN SWEEP — each twin OBSERVED RED under a module double (in memory)');
		runSequence(
			TWIN_LIST.map((oneTwin) => (stepDone) =>
				conjunctJudgeByRefId[oneTwin.conjunctRefId]([{ find: oneTwin.find, replace: oneTwin.replace }], (verdict) => {
					counted(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !verdict.pass, verdict.detail);
					harness.note(`RED-OBSERVED ${oneTwin.conjunctRefId} twin='${oneTwin.twinName}' → ${verdict.pass ? 'STILL PASSING' : 'FAIL'}: ${String(verdict.detail).slice(0, 300)}`);
					stepDone();
				})),
			() => {
				harness.equal('every conjunct and twin ran (a dropped callback leaves this short)', assertionTally.count, EXPECTED_ASSERTION_COUNT);
				suiteState.reportReached = true;
				harness.report();
			},
		);
	},
);
