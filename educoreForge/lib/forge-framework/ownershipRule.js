'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// ownershipRule.js — the ownership rule, declared and checked (guardFixes Build 5b; finding F-10; decision D16 "declare and
// check, change no graph", TQ 2026-11-30, with rider 1 "leave as the publisher lists" and rider 2 "allow within a declared
// family"). The rule is pass2/T2-ownershipInvariant-forRuling.md, R1 to R4:
//
//   R1 filing      every forged node but a root has a parentId naming a node of its own standard; a root has none.
//   R2 containment the parent has EXACTLY ONE edge to the child, of a shape (parent role, edge type, child role) the
//                  child's bundle declares as containment.
//   R3 root-filed  a role the bundle (or the framework: DmeEmbedText, embedTextDerivation.js files every text under the
//                  root and attaches it by EMBEDS_TEXT_OF) declares may be filed under the ROOT with no edge from it.
//   R4 use         an edge of one of the bundle's containment edge types that arrives from a node which is NOT the child's
//                  parent is a use, allowed only for a shape the bundle declares shareable; from another standard only when
//                  that row says acrossStandardsInFamily and the bundle's familyStandardNameList names both standards (rider
//                  2: the family is DECLARED, by name; the roots' own standardFamily differs inside the CTDL family).
//
// Each bundle declares its shapes as DATA in forges/<standardKey>/ownershipRuleDeclaration.json (the root's standardKey
// names the bundle). A standard with no declaration fails by name: an undeclared standard is never passed.
//
// SCOPE (STAID_HYACINTH ruling, 2026-12-01, on the 844 CEDS layer nodes the gold proof found): the rule judges the FORGE's
// nodes. A layer block's nodes (guide, textRepair: no parentId by design, hung by HAS_LAYER and DECLARES_* edges) are outside
// it, as the hub cards are (T2 S4), and are COUNTED in the row per standard and block, never silently dropped. A node is out
// of scope only when it carries the whole mark of a layer-block node: the label StandardLayer (vocabulary.STANDARD_LAYER_LABEL,
// which a layer block stamps on every node it holds), NOT the label StandardBase (which a base block stamps on every node it
// holds, build.js BASE_GRAPH_LABEL), a layer role (vocabulary.LAYER_ROLE_LIST) and a layerKey. A StandardLayer node without
// that whole mark, or a layer-role node without StandardLayer, FAILS by name, so the exclusion cannot become a hiding place.
// Edges are not scoped: a containment-type edge into or out of a layer node is judged as a use, and fails unless declared.
//
// The check reads a CENSUS, not a graph, so the same judge serves an in-memory graph (ownershipCensusFromGraph, the unit
// suites) and a materialised one (graph-structure-check.js reads the same rows by Cypher). Two row kinds, each grouped:
//   filing row  { childStandardName, childRole, filingState, parentStandardName, parentRole, parentEdgeTypeList,
//                 standardLayerLabelled, standardBaseLabelled, layerKey, layerVersion, nodeCount, firstStableId }
//   use row     { childStandardName, childRole, sourceStandardName, sourceRole, edgeType, edgeCount, firstChildStableId, firstSourceStableId }
// The in-memory census also lists the roots { standardName, standardKey, standardFamily }, for declarationsFor. A use row is any edge of a listed edge type whose source is
// not the child's parent; the judge reads only those of the child's own containment edge types.
//
//   ownershipCensusFromGraph({ nodeList, edgeList, containmentEdgeTypeList }) -> census (pure)
//       nodeList [{ stableId, standardName, role, parentId, labelList, layerKey?, layerVersion?, standardKey?, standardFamily? }]
//       edgeList [{ edgeType, fromStableId, toStableId }]
//   groupedFilingRowListOf(rawFilingRowList) / groupedUseRowListOf(rawUseRowList) -> the canonical grouping both producers use
//   declarationRefusalFor({ declaration, declarationFilePath }) -> '' or the refusal text
//   declarationsFor({ treeRootPath, rootRowList }) -> { declarationByStandardName, refusal }
//   containmentEdgeTypeListOf(declarationByStandardName) -> the sorted union the use rows must be read for
//   ownershipRuleRowFor({ ownershipCensus, declarationByStandardName, declarationRefusal }) -> { checkName, verdict, detail, measuredByStandard }
//       declarationRefusal: declarationsFor's refusal ('' when every declaration loaded); a refusal fails the row, named in it
//
// PURE except declarationsFor, which reads the declaration files. Bad arguments throw a named Error (refuse.byName); a
// declaration that is absent or malformed is a refusal string, handed to the caller's callback at its boundary.

const fs = require('fs');
const path = require('path');
const { DME_ROLES, BUILD_ATTESTATION_VERDICT, LAYER_ROLE_LIST, STANDARD_LAYER_LABEL } = require(path.join(__dirname, '..', 'vocabulary', 'vocabulary'));
const refuse = require('./refuse');

const CHECK_NAME = 'ownershipRule';
const DECLARATION_FILE_NAME = 'ownershipRuleDeclaration.json';
const DETAIL_ITEM_CAP = 6;
const ROOT_ROLE = DME_ROLES.STANDARD_ROOT;
// R3's framework-owned row: embedTextDerivation.js files every DmeEmbedText under the root; its owner is the EMBEDS_TEXT_OF edge
const FRAMEWORK_ROOT_FILED_WITHOUT_EDGE_ROLE_LIST = Object.freeze([DME_ROLES.EMBED_TEXT]);
const FILING_STATE = Object.freeze({ ABSENT: 'parentIdAbsent', UNRESOLVED: 'parentIdUnresolved', RESOLVED: 'parentIdResolved' });
const DME_ROLE_VALUE_LIST = Object.freeze(Object.values(DME_ROLES));
// the label every node of a base block carries (apps/graph-builder/lib/build.js BASE_GRAPH_LABEL; vocabulary names none)
const STANDARD_BASE_LABEL = 'StandardBase';
const FILING_ROW_FLAG_MEMBER_LIST = Object.freeze(['standardLayerLabelled', 'standardBaseLabelled']);
const nullWhenAbsent = (memberValue) => (memberValue === undefined ? null : memberValue);

// the declaration's closed shape: every member required, no other member allowed
const DECLARATION_MEMBER_LIST = Object.freeze(['_note', 'kitName', 'familyStandardNameList', 'containmentShapeList', 'rootFiledWithoutEdgeRoleList', 'shareableShapeList']);
const ROW_MEMBER_LIST_BY_SECTION = Object.freeze({
	containmentShapeList: Object.freeze(['parentRole', 'edgeType', 'childRole', 'why']),
	rootFiledWithoutEdgeRoleList: Object.freeze(['childRole', 'why']),
	shareableShapeList: Object.freeze(['sourceRole', 'edgeType', 'childRole', 'acrossStandardsInFamily', 'why']),
});
const ROLE_MEMBER_LIST = Object.freeze(['parentRole', 'childRole', 'sourceRole']);

const shapeTextOf = (fromRole, edgeType, childRole) => `${fromRole}-${edgeType}->${childRole}`;
const cappedText = (itemList) => `${itemList.slice(0, DETAIL_ITEM_CAP).join('; ')}${itemList.length > DETAIL_ITEM_CAP ? `; +${itemList.length - DETAIL_ITEM_CAP} more` : ''}`;
const smallerOf = (leftText, rightText) => (rightText === null || rightText === undefined || (leftText !== null && leftText !== undefined && leftText <= rightText) ? leftText : rightText);
const countInto = (countByName, nameText, increment) => {
	countByName[nameText] = (countByName[nameText] || 0) + increment;
};

// ---------------------------------------------------------------------------------------------------------------------
// the census: the grouping both producers share
// ---------------------------------------------------------------------------------------------------------------------

const groupedFilingRowListOf = (rawFilingRowList) => {
	if (!Array.isArray(rawFilingRowList)) {
		throw refuse.byName({ moduleName, what: `groupedFilingRowListOf: rawFilingRowList is ${typeof rawFilingRowList}, not an array`, where: 'pass the filing rows a census producer read ([] when the graph is empty)' });
	}
	const rowBySignature = {};
	rawFilingRowList.forEach((oneRow) => {
		if (!Array.isArray(oneRow.parentEdgeTypeList)) {
			throw refuse.byName({ moduleName, what: `groupedFilingRowListOf: a filing row for ${oneRow.firstStableId} carries parentEdgeTypeList ${JSON.stringify(oneRow.parentEdgeTypeList)}, not an array`, where: 'every filing row lists the types of the edges from its parent ([] when there are none); an absent list is not read as none' });
		}
		FILING_ROW_FLAG_MEMBER_LIST.filter((oneMember) => typeof oneRow[oneMember] !== 'boolean').forEach((oneMember) => {
			throw refuse.byName({ moduleName, what: `groupedFilingRowListOf: a filing row for ${oneRow.firstStableId} carries ${oneMember} ${JSON.stringify(oneRow[oneMember])}, not a boolean`, where: 'every filing row says whether its nodes carry StandardLayer and StandardBase; an absent mark is not read as no mark' });
		});
		const parentEdgeTypeList = oneRow.parentEdgeTypeList.slice().sort();
		const signatureText = JSON.stringify([oneRow.childStandardName, oneRow.childRole, oneRow.filingState, oneRow.parentStandardName, oneRow.parentRole, parentEdgeTypeList, oneRow.standardLayerLabelled, oneRow.standardBaseLabelled, nullWhenAbsent(oneRow.layerKey), nullWhenAbsent(oneRow.layerVersion)]);
		const existing = rowBySignature[signatureText];
		if (existing) {
			existing.nodeCount += Number(oneRow.nodeCount);
			existing.firstStableId = smallerOf(existing.firstStableId, oneRow.firstStableId);
			return;
		}
		rowBySignature[signatureText] = {
			childStandardName: oneRow.childStandardName,
			childRole: oneRow.childRole,
			filingState: oneRow.filingState,
			parentStandardName: oneRow.parentStandardName === undefined ? null : oneRow.parentStandardName,
			parentRole: oneRow.parentRole === undefined ? null : oneRow.parentRole,
			parentEdgeTypeList,
			standardLayerLabelled: oneRow.standardLayerLabelled,
			standardBaseLabelled: oneRow.standardBaseLabelled,
			layerKey: nullWhenAbsent(oneRow.layerKey),
			layerVersion: nullWhenAbsent(oneRow.layerVersion),
			nodeCount: Number(oneRow.nodeCount),
			firstStableId: oneRow.firstStableId,
		};
	});
	return Object.keys(rowBySignature).sort().map((signatureText) => rowBySignature[signatureText]);
};

const groupedUseRowListOf = (rawUseRowList) => {
	if (!Array.isArray(rawUseRowList)) {
		throw refuse.byName({ moduleName, what: `groupedUseRowListOf: rawUseRowList is ${typeof rawUseRowList}, not an array`, where: 'pass the use rows a census producer read ([] when there are none)' });
	}
	const rowBySignature = {};
	rawUseRowList.forEach((oneRow) => {
		const signatureText = JSON.stringify([oneRow.childStandardName, oneRow.childRole, oneRow.sourceStandardName, oneRow.sourceRole, oneRow.edgeType]);
		const existing = rowBySignature[signatureText];
		if (existing) {
			existing.edgeCount += Number(oneRow.edgeCount);
			if (smallerOf(oneRow.firstChildStableId, existing.firstChildStableId) !== existing.firstChildStableId || (oneRow.firstChildStableId === existing.firstChildStableId && oneRow.firstSourceStableId < existing.firstSourceStableId)) {
				existing.firstChildStableId = oneRow.firstChildStableId;
				existing.firstSourceStableId = oneRow.firstSourceStableId;
			}
			return;
		}
		rowBySignature[signatureText] = {
			childStandardName: oneRow.childStandardName,
			childRole: oneRow.childRole,
			sourceStandardName: oneRow.sourceStandardName,
			sourceRole: oneRow.sourceRole,
			edgeType: oneRow.edgeType,
			edgeCount: Number(oneRow.edgeCount),
			firstChildStableId: oneRow.firstChildStableId,
			firstSourceStableId: oneRow.firstSourceStableId,
		};
	});
	return Object.keys(rowBySignature).sort().map((signatureText) => rowBySignature[signatureText]);
};

// ownershipCensusFromGraph — the in-memory producer. Every node in nodeList is in the question (the caller leaves hub
// cards and the hub definition out, as the Cypher producer does by label); an edge with an end outside nodeList is
// counted in outsideEdgeCount and read no further.
const ownershipCensusFromGraph = ({ nodeList, edgeList, containmentEdgeTypeList }) => {
	if (!Array.isArray(nodeList) || !Array.isArray(edgeList) || !Array.isArray(containmentEdgeTypeList)) {
		throw refuse.byName({ moduleName, what: 'ownershipCensusFromGraph: nodeList, edgeList and containmentEdgeTypeList are each REQUIRED as arrays', where: 'pass the graph and containmentEdgeTypeListOf(declarationByStandardName)' });
	}
	const nodeByStableId = {};
	nodeList.forEach((oneNode) => {
		if (!Array.isArray(oneNode.labelList)) {
			throw refuse.byName({ moduleName, what: `ownershipCensusFromGraph: node '${oneNode.stableId}' carries no labelList`, where: 'every node carries its labels: the rule tells a layer-block node from a forge node by them' });
		}
		if (nodeByStableId[oneNode.stableId]) {
			throw refuse.byName({ moduleName, what: `ownershipCensusFromGraph: two nodes carry stableId '${oneNode.stableId}'`, where: 'a graph holds one node per stableId (replay MERGEs on it); the census is not taken over a duplicate' });
		}
		nodeByStableId[oneNode.stableId] = oneNode;
	});
	const parentEdgeTypeListByChildStableId = {};
	const rawUseRowList = [];
	let outsideEdgeCount = 0;
	edgeList.forEach((oneEdge) => {
		const childNode = nodeByStableId[oneEdge.toStableId];
		const sourceNode = nodeByStableId[oneEdge.fromStableId];
		if (!childNode || !sourceNode) {
			outsideEdgeCount += 1;
			return;
		}
		if (childNode.parentId === oneEdge.fromStableId) {
			(parentEdgeTypeListByChildStableId[oneEdge.toStableId] = parentEdgeTypeListByChildStableId[oneEdge.toStableId] || []).push(oneEdge.edgeType);
			return;
		}
		if (containmentEdgeTypeList.indexOf(oneEdge.edgeType) !== -1) {
			rawUseRowList.push({
				childStandardName: childNode.standardName, childRole: childNode.role, sourceStandardName: sourceNode.standardName, sourceRole: sourceNode.role,
				edgeType: oneEdge.edgeType, edgeCount: 1, firstChildStableId: childNode.stableId, firstSourceStableId: sourceNode.stableId,
			});
		}
	});
	const rawFilingRowList = nodeList.map((oneNode) => {
		const parentNode = oneNode.parentId === undefined || oneNode.parentId === null ? undefined : nodeByStableId[oneNode.parentId];
		const filingStateFor = () => {
			if (oneNode.parentId === undefined || oneNode.parentId === null) {
				return FILING_STATE.ABSENT;
			}
			return parentNode ? FILING_STATE.RESOLVED : FILING_STATE.UNRESOLVED;
		};
		return {
			childStandardName: oneNode.standardName, childRole: oneNode.role, filingState: filingStateFor(),
			parentStandardName: parentNode ? parentNode.standardName : null, parentRole: parentNode ? parentNode.role : null,
			parentEdgeTypeList: parentEdgeTypeListByChildStableId[oneNode.stableId] || [],
			standardLayerLabelled: oneNode.labelList.indexOf(STANDARD_LAYER_LABEL) !== -1, standardBaseLabelled: oneNode.labelList.indexOf(STANDARD_BASE_LABEL) !== -1,
			layerKey: nullWhenAbsent(oneNode.layerKey), layerVersion: nullWhenAbsent(oneNode.layerVersion), nodeCount: 1, firstStableId: oneNode.stableId,
		};
	});
	const rootRowList = nodeList.filter((oneNode) => oneNode.role === ROOT_ROLE).map((oneNode) => ({ standardName: oneNode.standardName, standardKey: oneNode.standardKey, standardFamily: oneNode.standardFamily }));
	return { rootRowList, filingRowList: groupedFilingRowListOf(rawFilingRowList), useRowList: groupedUseRowListOf(rawUseRowList), outsideEdgeCount };
};

// ---------------------------------------------------------------------------------------------------------------------
// the declarations
// ---------------------------------------------------------------------------------------------------------------------

const declarationRefusalFor = ({ declaration, declarationFilePath }) => {
	const faultList = [];
	if (!declaration || typeof declaration !== 'object' || Array.isArray(declaration)) {
		return `${declarationFilePath}: the declaration is not a JSON object`;
	}
	const memberNameList = Object.keys(declaration);
	DECLARATION_MEMBER_LIST.filter((oneMember) => memberNameList.indexOf(oneMember) === -1).forEach((oneMember) => faultList.push(`member '${oneMember}' is absent`));
	memberNameList.filter((oneMember) => DECLARATION_MEMBER_LIST.indexOf(oneMember) === -1).forEach((oneMember) => faultList.push(`member '${oneMember}' is not part of the declaration (${DECLARATION_MEMBER_LIST.join(', ')})`));
	['_note', 'kitName'].forEach((oneMember) => {
		if (memberNameList.indexOf(oneMember) !== -1 && (typeof declaration[oneMember] !== 'string' || declaration[oneMember].trim() === '')) {
			faultList.push(`'${oneMember}' is not a non-empty string`);
		}
	});
	Object.keys(ROW_MEMBER_LIST_BY_SECTION).forEach((sectionName) => {
		const rowList = declaration[sectionName];
		if (rowList === undefined) {
			return;
		}
		if (!Array.isArray(rowList)) {
			faultList.push(`'${sectionName}' is not an array`);
			return;
		}
		const seenSignatureList = [];
		rowList.forEach((oneRow, rowIndex) => {
			const rowLabel = `${sectionName}[${rowIndex}]`;
			if (!oneRow || typeof oneRow !== 'object' || Array.isArray(oneRow)) {
				faultList.push(`${rowLabel} is not an object`);
				return;
			}
			const expectedMemberList = ROW_MEMBER_LIST_BY_SECTION[sectionName];
			const rowMemberList = Object.keys(oneRow);
			if (rowMemberList.length !== expectedMemberList.length || expectedMemberList.some((oneMember) => rowMemberList.indexOf(oneMember) === -1)) {
				faultList.push(`${rowLabel} carries ${rowMemberList.join(', ')}; exactly ${expectedMemberList.join(', ')} are declared`);
				return;
			}
			ROLE_MEMBER_LIST.filter((oneMember) => oneRow[oneMember] !== undefined && DME_ROLE_VALUE_LIST.indexOf(oneRow[oneMember]) === -1).forEach((oneMember) => faultList.push(`${rowLabel}.${oneMember} '${oneRow[oneMember]}' is not a DME role`));
			if (oneRow.edgeType !== undefined && (typeof oneRow.edgeType !== 'string' || oneRow.edgeType === '')) {
				faultList.push(`${rowLabel}.edgeType is not a non-empty string`);
			}
			if (typeof oneRow.why !== 'string' || oneRow.why.trim() === '') {
				faultList.push(`${rowLabel}.why is not a non-empty string (each row says what the kit forges, and where)`);
			}
			if (sectionName === 'shareableShapeList' && typeof oneRow.acrossStandardsInFamily !== 'boolean') {
				faultList.push(`${rowLabel}.acrossStandardsInFamily is not a boolean`);
			}
			if (sectionName === 'rootFiledWithoutEdgeRoleList' && FRAMEWORK_ROOT_FILED_WITHOUT_EDGE_ROLE_LIST.indexOf(oneRow.childRole) !== -1) {
				faultList.push(`${rowLabel}.childRole '${oneRow.childRole}' is the framework's own row (ownershipRule.js FRAMEWORK_ROOT_FILED_WITHOUT_EDGE_ROLE_LIST); a bundle does not repeat it`);
			}
			const signatureText = JSON.stringify(expectedMemberList.filter((oneMember) => oneMember !== 'why' && oneMember !== 'acrossStandardsInFamily').map((oneMember) => oneRow[oneMember]));
			if (seenSignatureList.indexOf(signatureText) !== -1) {
				faultList.push(`${rowLabel} repeats an earlier row (${signatureText})`);
			}
			seenSignatureList.push(signatureText);
		});
	});
	if (memberNameList.indexOf('familyStandardNameList') !== -1) {
		const familyStandardNameList = declaration.familyStandardNameList;
		if (!Array.isArray(familyStandardNameList) || familyStandardNameList.some((oneName) => typeof oneName !== 'string' || oneName === '') || new Set(familyStandardNameList).size !== familyStandardNameList.length) {
			faultList.push("'familyStandardNameList' is not an array of distinct non-empty standard names ([] when the kit forges no family)");
		} else if (familyStandardNameList.length === 1) {
			faultList.push("'familyStandardNameList' names one standard; a family has two or more ([] when the kit forges no family)");
		} else if (Array.isArray(declaration.shareableShapeList) && familyStandardNameList.length === 0 && declaration.shareableShapeList.some((oneRow) => oneRow && oneRow.acrossStandardsInFamily === true)) {
			faultList.push("a shareable row says acrossStandardsInFamily, but 'familyStandardNameList' is empty: the family is declared by name or not at all");
		}
	}
	if (Array.isArray(declaration.containmentShapeList) && Array.isArray(declaration.shareableShapeList)) {
		const containmentEdgeTypeList = declaration.containmentShapeList.map((oneRow) => oneRow && oneRow.edgeType);
		declaration.shareableShapeList.forEach((oneRow, rowIndex) => {
			if (oneRow && containmentEdgeTypeList.indexOf(oneRow.edgeType) === -1) {
				faultList.push(`shareableShapeList[${rowIndex}].edgeType '${oneRow.edgeType}' is no containment edge type of this declaration, so R4 never reads it (a use is declared only for a containment edge type)`);
			}
		});
	}
	return faultList.length ? `${declarationFilePath}: ${faultList.join('; ')}` : '';
};

// JSON.parse throws on malformed text: translated to a value at this one boundary (graph-structure-check.js
// parsedCensusFileFor is the same form), never used to steer anything else
const parsedDeclarationFileFor = (declarationFilePath) => {
	try {
		return { declaration: JSON.parse(fs.readFileSync(declarationFilePath, 'utf8')), parseError: '' };
	} catch (parseError) {
		return { declaration: undefined, parseError: parseError.message };
	}
};

// declarationsFor — one declaration per standard root, from forges/<standardKey>/ownershipRuleDeclaration.json. A root
// with no standardKey, an absent file, a file that does not parse and a malformed declaration are each refused by name.
const declarationsFor = ({ treeRootPath, rootRowList }) => {
	if (typeof treeRootPath !== 'string' || treeRootPath === '' || !Array.isArray(rootRowList)) {
		throw refuse.byName({ moduleName, what: 'declarationsFor: treeRootPath (a non-empty string) and rootRowList (an array) are REQUIRED', where: 'pass the educoreForge tree root and the census rootRowList' });
	}
	const declarationByStandardName = {};
	const refusalList = [];
	rootRowList.forEach(({ standardName, standardKey }) => {
		if (typeof standardKey !== 'string' || !/^[A-Za-z0-9_]+$/.test(standardKey)) {
			refusalList.push(`${standardName}: its root carries standardKey ${JSON.stringify(standardKey)}, so no bundle declaration can be found for it`);
			return;
		}
		const declarationFilePath = path.join(treeRootPath, 'forges', standardKey, DECLARATION_FILE_NAME);
		if (!fs.existsSync(declarationFilePath)) {
			refusalList.push(`${standardName}: no ownership declaration at ${path.relative(treeRootPath, declarationFilePath)} (every bundle declares its containment shapes; an undeclared standard is never passed)`);
			return;
		}
		const parsed = parsedDeclarationFileFor(declarationFilePath);
		if (parsed.parseError) {
			refusalList.push(`${standardName}: ${path.relative(treeRootPath, declarationFilePath)} does not parse (${parsed.parseError})`);
			return;
		}
		const declarationRefusal = declarationRefusalFor({ declaration: parsed.declaration, declarationFilePath: path.relative(treeRootPath, declarationFilePath) });
		if (declarationRefusal) {
			refusalList.push(`${standardName}: ${declarationRefusal}`);
			return;
		}
		declarationByStandardName[standardName] = Object.freeze({ ...parsed.declaration, declarationFilePath: path.relative(treeRootPath, declarationFilePath) });
	});
	return { declarationByStandardName, refusal: refusalList.length ? `${moduleName}: ${refusalList.join(' | ')}` : '' };
};

const containmentEdgeTypeListOf = (declarationByStandardName) => {
	const edgeTypeList = [];
	Object.keys(declarationByStandardName).forEach((standardName) => {
		declarationByStandardName[standardName].containmentShapeList.forEach((oneRow) => {
			if (edgeTypeList.indexOf(oneRow.edgeType) === -1) {
				edgeTypeList.push(oneRow.edgeType);
			}
		});
	});
	return edgeTypeList.sort();
};

// ---------------------------------------------------------------------------------------------------------------------
// the judge
// ---------------------------------------------------------------------------------------------------------------------

const ownershipRuleRowFor = ({ ownershipCensus, declarationByStandardName, declarationRefusal }) => {
	if (!ownershipCensus || !Array.isArray(ownershipCensus.filingRowList) || !Array.isArray(ownershipCensus.useRowList)) {
		throw refuse.byName({ moduleName, what: 'ownershipRuleRowFor: ownershipCensus with filingRowList and useRowList is REQUIRED', where: 'pass ownershipCensusFromGraph(...) or the rows graph-structure-check.js reads' });
	}
	if (!declarationByStandardName || typeof declarationByStandardName !== 'object' || typeof declarationRefusal !== 'string') {
		throw refuse.byName({ moduleName, what: 'ownershipRuleRowFor: declarationByStandardName (an object) and declarationRefusal (a string, \'\' when every declaration loaded) are REQUIRED', where: 'pass both members of declarationsFor(...)' });
	}
	const findingList = declarationRefusal === '' ? [] : [`the declarations did not all load: ${declarationRefusal}`];
	const measuredByStandard = {};
	const measuredFor = (standardName) => {
		if (!measuredByStandard[standardName]) {
			const declaration = declarationByStandardName[standardName];
			measuredByStandard[standardName] = {
				kitName: declaration ? declaration.kitName : null,
				nodeCount: 0,
				containmentCountByShape: {},
				rootFiledWithoutEdgeCountByRole: {},
				useEdgeCountByShape: {},
				crossStandardUseEdgeCount: 0,
				notJudgedLayerNodeCountByBlock: {},
				findingCount: 0,
			};
		}
		return measuredByStandard[standardName];
	};
	const findingFor = (standardName, findingText) => {
		measuredFor(standardName).findingCount += 1;
		findingList.push(`${standardName}: ${findingText}`);
	};
	const undeclaredStandardNameList = [];
	const declarationOf = (standardName) => {
		const declaration = declarationByStandardName[standardName];
		if (!declaration && undeclaredStandardNameList.indexOf(standardName) === -1) {
			undeclaredStandardNameList.push(standardName);
			findingFor(standardName, 'no ownership declaration was loaded for this standard; its nodes are not judged and the check fails');
		}
		return declaration;
	};

	ownershipCensus.filingRowList.forEach((oneRow) => {
		const standardName = oneRow.childStandardName;
		const measured = measuredFor(standardName);
		measured.nodeCount += oneRow.nodeCount;
		const declaration = declarationOf(standardName);
		if (!declaration) {
			return;
		}
		const countText = `${oneRow.nodeCount} ${oneRow.childRole} node(s)`;
		const firstText = `(first: ${oneRow.firstStableId})`;
		// the layer scope (see the header): out of the rule only with the whole mark of a layer-block node
		const isLayerRole = LAYER_ROLE_LIST.indexOf(oneRow.childRole) !== -1;
		if (oneRow.standardLayerLabelled || isLayerRole) {
			const carriesWholeLayerMark = oneRow.standardLayerLabelled && !oneRow.standardBaseLabelled && isLayerRole && typeof oneRow.layerKey === 'string' && oneRow.layerKey !== '';
			if (carriesWholeLayerMark) {
				countInto(measured.notJudgedLayerNodeCountByBlock, `${oneRow.layerKey}@${oneRow.layerVersion}`, oneRow.nodeCount);
				return;
			}
			findingFor(standardName, `LAYER SCOPE — ${countText} carry ${oneRow.standardLayerLabelled ? STANDARD_LAYER_LABEL : `a layer role without ${STANDARD_LAYER_LABEL}`} but not the whole mark of a layer-block node (${STANDARD_LAYER_LABEL}, not ${STANDARD_BASE_LABEL}, a layer role, a layerKey: here ${oneRow.standardLayerLabelled ? '' : 'no '}${STANDARD_LAYER_LABEL}, ${oneRow.standardBaseLabelled ? '' : 'no '}${STANDARD_BASE_LABEL}, role ${oneRow.childRole}, layerKey ${JSON.stringify(oneRow.layerKey)}); a forge node is judged, a layer node is counted, nothing is both ${firstText}`);
			return;
		}
		if (oneRow.childRole === ROOT_ROLE) {
			if (oneRow.filingState !== FILING_STATE.ABSENT) {
				findingFor(standardName, `R1 — ${countText} that are roots carry a parentId ${firstText}`);
			}
			return;
		}
		if (oneRow.filingState === FILING_STATE.ABSENT) {
			findingFor(standardName, `R1 — ${countText} carry no parentId ${firstText}`);
			return;
		}
		if (oneRow.filingState === FILING_STATE.UNRESOLVED) {
			findingFor(standardName, `R1 — ${countText} carry a parentId that names no forged node ${firstText}`);
			return;
		}
		if (oneRow.parentStandardName !== standardName) {
			findingFor(standardName, `R1 — ${countText} are filed under a ${oneRow.parentRole} of another standard, ${oneRow.parentStandardName} ${firstText}`);
			return;
		}
		if (oneRow.parentEdgeTypeList.length === 0) {
			const rootFiledRoleList = FRAMEWORK_ROOT_FILED_WITHOUT_EDGE_ROLE_LIST.concat(declaration.rootFiledWithoutEdgeRoleList.map((oneDeclared) => oneDeclared.childRole));
			if (oneRow.parentRole === ROOT_ROLE && rootFiledRoleList.indexOf(oneRow.childRole) !== -1) {
				countInto(measured.rootFiledWithoutEdgeCountByRole, oneRow.childRole, oneRow.nodeCount);
				return;
			}
			findingFor(standardName, `R2 — ${countText} are filed under a ${oneRow.parentRole} that has no edge to them${oneRow.parentRole === ROOT_ROLE ? ', and the role is not declared filed under the root without an edge (R3)' : ''} ${firstText}`);
			return;
		}
		if (oneRow.parentEdgeTypeList.length > 1) {
			findingFor(standardName, `R2 — ${countText} have ${oneRow.parentEdgeTypeList.length} edges from their ${oneRow.parentRole} parent (${oneRow.parentEdgeTypeList.join(', ')}); a parent has exactly one ${firstText}`);
			return;
		}
		const edgeType = oneRow.parentEdgeTypeList[0];
		const declaredShape = declaration.containmentShapeList.some((oneShape) => oneShape.parentRole === oneRow.parentRole && oneShape.edgeType === edgeType && oneShape.childRole === oneRow.childRole);
		if (!declaredShape) {
			findingFor(standardName, `R2 — ${countText} are reached from their ${oneRow.parentRole} parent by ${edgeType}, a containment shape ${shapeTextOf(oneRow.parentRole, edgeType, oneRow.childRole)} the declaration does not list ${firstText}`);
			return;
		}
		countInto(measured.containmentCountByShape, shapeTextOf(oneRow.parentRole, edgeType, oneRow.childRole), oneRow.nodeCount);
	});

	ownershipCensus.useRowList.forEach((oneRow) => {
		const standardName = oneRow.childStandardName;
		const declaration = declarationOf(standardName);
		if (!declaration) {
			return;
		}
		const isContainmentEdgeType = declaration.containmentShapeList.some((oneShape) => oneShape.edgeType === oneRow.edgeType);
		if (!isContainmentEdgeType) {
			return;
		}
		const measured = measuredFor(standardName);
		const crossStandard = oneRow.sourceStandardName !== standardName;
		const shareableRow = declaration.shareableShapeList.find((oneShape) => oneShape.sourceRole === oneRow.sourceRole && oneShape.edgeType === oneRow.edgeType && oneShape.childRole === oneRow.childRole);
		const edgeText = `${oneRow.edgeCount} ${oneRow.edgeType} edge(s) from a ${oneRow.sourceRole}${crossStandard ? ` of ${oneRow.sourceStandardName}` : ''} that is not the ${oneRow.childRole}'s parent`;
		const firstText = `(first: ${oneRow.childRole} ${oneRow.firstChildStableId} from ${oneRow.firstSourceStableId})`;
		if (!shareableRow) {
			findingFor(standardName, `R4 — ${edgeText}: a use of ${shapeTextOf(oneRow.sourceRole, oneRow.edgeType, oneRow.childRole)} the declaration does not list shareable ${firstText}`);
			return;
		}
		if (crossStandard) {
			const familyHolds = shareableRow.acrossStandardsInFamily && declaration.familyStandardNameList.indexOf(standardName) !== -1 && declaration.familyStandardNameList.indexOf(oneRow.sourceStandardName) !== -1;
			if (!familyHolds) {
				findingFor(standardName, `R4 — ${edgeText}: a use across standards the declaration does not allow (its family: ${declaration.familyStandardNameList.length ? declaration.familyStandardNameList.join(', ') : 'none'}) ${firstText}`);
				return;
			}
			measured.crossStandardUseEdgeCount += oneRow.edgeCount;
		}
		countInto(measured.useEdgeCountByShape, shapeTextOf(oneRow.sourceRole, oneRow.edgeType, oneRow.childRole), oneRow.edgeCount);
	});

	const standardNameList = Object.keys(measuredByStandard).sort();
	const notJudgedTextList = standardNameList.filter((standardName) => Object.keys(measuredByStandard[standardName].notJudgedLayerNodeCountByBlock).length > 0).map((standardName) => {
		const countByBlock = measuredByStandard[standardName].notJudgedLayerNodeCountByBlock;
		const blockNameList = Object.keys(countByBlock).sort();
		return `${blockNameList.reduce((soFar, blockName) => soFar + countByBlock[blockName], 0)} ${STANDARD_LAYER_LABEL} nodes of ${standardName}, layer blocks ${blockNameList.map((blockName) => `${blockName} (${countByBlock[blockName]})`).join(' and ')}`;
	});
	const notJudgedText = notJudgedTextList.length ? `; not judged: ${notJudgedTextList.join('; ')}` : '';
	return {
		checkName: CHECK_NAME,
		verdict: findingList.length === 0 && standardNameList.length > 0 ? BUILD_ATTESTATION_VERDICT.PASS : BUILD_ATTESTATION_VERDICT.FAIL,
		detail: findingList.length === 0
			? (standardNameList.length > 0
				? `${standardNameList.length} standard(s) (${standardNameList.join(', ')}): every node is filed under one parent of its standard by one declared containment edge, or is a declared root-filed role; every other containment-type edge is a declared use${notJudgedText}`
				: 'FAILED — the census holds no forged node, so the ownership rule judged nothing')
			: `FAILED — ${cappedText(findingList)}${notJudgedText}`,
		measuredByStandard,
	};
};

module.exports = {
	moduleName,
	CHECK_NAME,
	DECLARATION_FILE_NAME,
	FILING_STATE,
	FRAMEWORK_ROOT_FILED_WITHOUT_EDGE_ROLE_LIST,
	STANDARD_BASE_LABEL,
	ownershipCensusFromGraph,
	groupedFilingRowListOf,
	groupedUseRowListOf,
	declarationRefusalFor,
	declarationsFor,
	containmentEdgeTypeListOf,
	ownershipRuleRowFor,
};
