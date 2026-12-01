'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// graph-structure-check.js — the structure checks PLAN G5 and G6 asked for, read from a materialised graph (campaign P4a).
//
//   instanceStructure (G5) — for EVERY standard that has instances (SIF Fields, PESC occurrences; DmeInstance since P3):
//       every instance has exactly ONE declaration (one incoming HAS_INSTANCE, from a DmeProperty of its own standard) and
//       exactly ONE owner (one incoming edge of the type graphStructureRules.json names for its label suffix: HAS_FIELD
//       from its SIF object, HAS_CHILD from its PESC parent); every declaration with instances carries no match edge of its
//       own (its mappings live on its instances, so the two can never be counted twice); a declaration that records an
//       instanceCount (SIF Questions) records its HAS_INSTANCE out-degree. Until P4a only SIF's forge gate checked this.
//   codeListStructure (G6) — per standard: option sets, option values, empty option sets (reported, not failed: CEDS 2 and
//       Ed-Fi 46 are real), and every option value owned by exactly ONE option set of its own standard; where the
//       standard's family declares a frozen SOURCE census (graphStructureRules.json; PESC's releaseCensus.json, counted
//       from the release files by a tool separate from the walk), the graph's option set and value counts must equal it.
//   rootOwnership (G5's other half; a VERDICT since forgeClean lane CLEAN, R2, 2026-10-08, PLAN G19) — per standard and
//       role, the content nodes no directed path (any edge type, depth ROOT_REACH_DEPTH) from the standard's root reaches
//       (text nodes, hub cards and the hub definition are outside the question). FAIL when any standard has one, naming
//       the standard, the roles and the orphans' stableIds (a capped sample, read by a second query only when a standard
//       fails, so a clean graph pays for one walk). W-C-1 made every SIF node reachable; lane CLEAN made every PESC node
//       reachable; until R2 the row was only a measurement, so nothing stopped a new orphan.
//   dmeTextField (lane FIX, Fix 3, 2026-10-09; a VERDICT) — graph-contract DME_TEXT_FIELD_RULE: the DME reads one text
//       field, description. FAIL when a standard has DmeClass/DmeProperty nodes and none carries description, or when any
//       content node carries a source text (PESC's documentation) without description. GOLD_EVAL_261009_ct17 fails it: its
//       eight PESC releases carried 0 descriptions beside 10,472 documentation texts, which is how askMilo saw no PESC text.
//   fulltextIndex (lane BM25, 2026-10-10; a VERDICT) — graph-contract §10b: the graph carries exactly ONE FULLTEXT index, on
//       the declared label, over the declared properties in order, with the declared analyzer, named <graph>_fulltext.
//       FAIL names what differs. The nodes the declared vector slot's index searches (:ForgedNode with embedding) that carry
//       none of those properties are the keyword leg's GAP: REPORTED per standard and role, not failed (measured on the
//       ct17 gold: 101 PESC anonymous DmeClass types, no name and no description; graph-contract §10b says why). A node in
//       the gap is reachable by the vector leg only, and the detail says so. GOLD_EVAL_261009_ct17text fails the check: it
//       has no FULLTEXT index at all (TQ: "No BM25/fulltext is a bug").
//
//   ownershipRule (guardFixes Build 5b, F-10, D16 "declare and check, change no graph"; a VERDICT) — R1 to R4 of
//       lib/forge-framework/ownershipRule.js: every node but a root is filed (parentId) under a node of its own standard
//       whose ONE edge to it is a containment shape its bundle declares (forges/<standardKey>/ownershipRuleDeclaration.json),
//       or is a role declared filed under the root without an edge; every other edge of a containment edge type is a use
//       the bundle declares shareable (across standards only inside a declared family). Two grouped reads (filing, uses);
//       the judge is ownershipRule.ownershipRuleRowFor, the same one the in-memory suites run. FAIL names the standard,
//       the rule, the shape and the first stableId. An absent or malformed declaration fails the row by name.
//
// The forgeCensus attestation (forge-census-gate.js) folds all six checks into its row at every -build; the
// standalone tools/graphStructureCheck.js runs all six against a named container, read-only.
//
//   instanceStructureRowFor({ instanceRowList, declarationRowList }) -> row (pure)
//   codeListStructureRowFor({ optionValueRowList, optionSetRowList, sourceCodeListCensusByStandard }) -> row (pure)
//   rootOwnershipRowFor({ rootRoleRowList, unreachedStableIdListByStandard }) -> row (pure; the orphan names are optional)
//   unreachedStableIdListFor({ reachedStableIdList, contentStableIdList }) -> the sorted orphans (pure)
//   dmeTextFieldRowFor({ dmeTextRowList }) -> row (pure)
//   fulltextIndexRowFor({ fulltextIndexRowList, fulltextCoverageRowList }) -> row (pure)
//   ownershipRuleCheckRowFor({ filingRowList, useRowList, ownershipDeclarationLoad }) -> row (pure; the judge is ownershipRule.js)
//   runGraphStructureCheck({ session, checkNameList, sourceCodeListCensusByStandard, ownershipDeclarationLoad }, callback(err, checkRowList))
//     ownershipDeclarationLoad: { declarationByStandardName, refusal } (ownershipDeclarationLoadFor), REQUIRED when the list names ownershipRule
//   sourceCodeListCensusFor({ treeRootPath, standardDefinitionRowList }) -> { sourceCodeListCensusByStandard, refusal }
//   ownershipDeclarationLoadFor({ treeRootPath, standardDefinitionRowList }) -> { declarationByStandardName, refusal }
//
// Async style: callback(errString, result). No async/await, no try/catch-for-control-flow.

const fs = require('fs');
const path = require('path');
const vocabulary = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const ownershipRule = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'ownershipRule'));

const GRAPH_STRUCTURE_RULES = Object.freeze(JSON.parse(fs.readFileSync(path.join(__dirname, 'graphStructureRules.json'), 'utf8')));
// ⟪guardFixes Build 1b, R12-B6⟫ a rule section is REQUIRED as a non-empty object: spreading an absent one gave {}, and the
// instance check then passed over no declared suffix at all (configuration is refused by name, never quietly emptied)
const ruleSectionOf = (sectionName) => {
	const ruleSection = GRAPH_STRUCTURE_RULES[sectionName];
	if (!ruleSection || typeof ruleSection !== 'object' || Array.isArray(ruleSection) || Object.keys(ruleSection).length === 0) {
		throw new Error(`${moduleName}: graphStructureRules.json carries no non-empty '${sectionName}' object (${JSON.stringify(ruleSection)}) — the structure checks would run over no rule`);
	}
	return Object.freeze({ ...ruleSection });
};
const INSTANCE_OWNER_EDGE_TYPE_BY_LABEL_SUFFIX = ruleSectionOf('instanceOwnerEdgeTypeByLabelSuffix');
const CODE_LIST_SOURCE_CENSUS_RULE_BY_STANDARD_FAMILY = ruleSectionOf('codeListSourceCensusRuleByStandardFamily');
// the deepest directed path the root-ownership check follows (measured: 14 reaches every SIF and Ed-Fi node, and every
// PESC node since lane CLEAN). A node only deeper reads as an orphan: the verdict errs toward FAIL, never toward a pass.
const ROOT_REACH_DEPTH = 14;
const DETAIL_ITEM_CAP = 6;

const INSTANCE_STRUCTURE_CYPHER = `
	MATCH (i:ForgedNode) WHERE i.role = $instanceRole
	WITH i,
	     COUNT { (anyDeclaration)-[:${vocabulary.EDGE_TYPES.HAS_INSTANCE}]->(i) } AS declarationEdgeCount,
	     COUNT { (declaration:ForgedNode)-[:${vocabulary.EDGE_TYPES.HAS_INSTANCE}]->(i) WHERE declaration.role = $propertyRole AND declaration._source = i._source } AS ownDeclarationCount
	UNWIND $ownerEdgeTypeList AS ownerEdgeType
	WITH i, declarationEdgeCount, ownDeclarationCount, ownerEdgeType, COUNT { ()-[ownerEdge]->(i) WHERE type(ownerEdge) = ownerEdgeType } AS ownerEdgeInCount
	RETURN i._source AS standardName, labels(i) AS labelList, ownerEdgeType, count(i) AS instanceCount,
	       count(CASE WHEN declarationEdgeCount = 1 AND ownDeclarationCount = 1 THEN 1 END) AS oneDeclarationInstanceCount,
	       count(CASE WHEN ownerEdgeInCount = 1 THEN 1 END) AS oneOwnerInstanceCount`;
const DECLARATION_STRUCTURE_CYPHER = `
	MATCH (d:ForgedNode) WHERE d.role = $propertyRole AND EXISTS { (d)-[:${vocabulary.EDGE_TYPES.HAS_INSTANCE}]->() }
	WITH d, COUNT { (d)-[:${vocabulary.EDGE_TYPES.HAS_INSTANCE}]->() } AS instanceOutDegree, COUNT { (d)-->(:HubReference) } AS ownMatchEdgeCount
	RETURN d._source AS standardName, count(d) AS declarationCount,
	       count(CASE WHEN d.instanceCount IS NOT NULL AND d.instanceCount <> instanceOutDegree THEN 1 END) AS instanceCountMismatchCount,
	       count(CASE WHEN ownMatchEdgeCount > 0 THEN 1 END) AS declarationWithOwnMatchEdgeCount`;
const OPTION_VALUE_STRUCTURE_CYPHER = `
	MATCH (v:ForgedNode) WHERE v.role = $optionValueRole
	WITH v, COUNT { (anyOwner)-[:${vocabulary.EDGE_TYPES.HAS_VALUE}]->(v) } AS ownerEdgeCount,
	     COUNT { (optionSet:ForgedNode)-[:${vocabulary.EDGE_TYPES.HAS_VALUE}]->(v) WHERE optionSet.role = $optionSetRole AND optionSet._source = v._source } AS ownOptionSetCount
	RETURN v._source AS standardName, count(v) AS optionValueCount, count(CASE WHEN ownerEdgeCount = 1 AND ownOptionSetCount = 1 THEN 1 END) AS oneOptionSetValueCount`;
const OPTION_SET_STRUCTURE_CYPHER = `
	MATCH (s:ForgedNode) WHERE s.role = $optionSetRole
	WITH s, COUNT { (s)-[:${vocabulary.EDGE_TYPES.HAS_VALUE}]->(:ForgedNode) } AS valueCount
	RETURN s._source AS standardName, count(s) AS optionSetCount, count(CASE WHEN valueCount = 0 THEN 1 END) AS emptyOptionSetCount`;
// one directed walk per root collects the roles it reaches; the content totals per role are counted SEPARATELY and the two
// subtracted — a membership test per node (NOT n IN list, or NOT EXISTS over a path) is quadratic and ran for minutes
const ROOT_OWNERSHIP_CYPHER = `
	MATCH (root:ForgedNode) WHERE root.role = $standardRootRole
	CALL {
		WITH root
		MATCH (root)-[*1..${ROOT_REACH_DEPTH}]->(reached:ForgedNode) WHERE reached._source = root._source AND NOT reached:HubReference AND NOT reached:HubDefinition
		WITH DISTINCT reached
		RETURN collect(reached.role) AS reachedRoleList
	}
	CALL {
		WITH root
		MATCH (n:ForgedNode) WHERE n._source = root._source AND n <> root AND n.role <> $embedTextRole AND NOT n:HubReference AND NOT n:HubDefinition
		RETURN n.role AS role, count(n) AS contentNodeCount
	}
	RETURN root._source AS standardName, role, contentNodeCount, size([reachedRole IN reachedRoleList WHERE reachedRole = role]) AS reachedNodeCount
	ORDER BY standardName, role`;
// the two stableId lists of ONE failing standard, diffed in JavaScript (a Set): the orphans' names for the verdict. Run
// only for a standard the count query found short, because a membership test inside Cypher is quadratic (see above)
const ROOT_OWNERSHIP_STABLE_ID_CYPHER = `
	MATCH (root:ForgedNode) WHERE root.role = $standardRootRole AND root._source = $standardName
	CALL {
		WITH root
		MATCH (root)-[*1..${ROOT_REACH_DEPTH}]->(reached:ForgedNode) WHERE reached._source = root._source AND NOT reached:HubReference AND NOT reached:HubDefinition
		RETURN collect(DISTINCT reached.stableId) AS reachedStableIdList
	}
	CALL {
		WITH root
		MATCH (n:ForgedNode) WHERE n._source = root._source AND n <> root AND n.role <> $embedTextRole AND NOT n:HubReference AND NOT n:HubDefinition
		RETURN collect(n.stableId) AS contentStableIdList
	}
	RETURN reachedStableIdList, contentStableIdList`;

const labelSuffixOf = (labelList) => Object.keys(INSTANCE_OWNER_EDGE_TYPE_BY_LABEL_SUFFIX).filter((labelSuffix) => labelList.some((oneLabel) => oneLabel !== vocabulary.DME_ROLES.INSTANCE && oneLabel.endsWith(labelSuffix)));
const cappedText = (itemList) => `${itemList.slice(0, DETAIL_ITEM_CAP).join('; ')}${itemList.length > DETAIL_ITEM_CAP ? `; +${itemList.length - DETAIL_ITEM_CAP} more` : ''}`;
const verdictOf = (failureList) => (failureList.length === 0 ? vocabulary.BUILD_ATTESTATION_VERDICT.PASS : vocabulary.BUILD_ATTESTATION_VERDICT.FAIL);

// instanceStructureRowFor — one row per (standard, label set, owner edge type) from INSTANCE_STRUCTURE_CYPHER; the row whose
// owner edge type is the one declared for the label's suffix is the one judged
const instanceStructureRowFor = ({ instanceRowList, declarationRowList }) => {
	const failureList = [];
	const measuredByStandard = {};
	instanceRowList.forEach((oneRow) => {
		const suffixList = labelSuffixOf(oneRow.labelList);
		if (suffixList.length !== 1) {
			if (oneRow.ownerEdgeType === Object.values(INSTANCE_OWNER_EDGE_TYPE_BY_LABEL_SUFFIX)[0]) {
				failureList.push(`${oneRow.standardName}: ${oneRow.instanceCount} instance(s) labelled ${oneRow.labelList.join(':')} match ${suffixList.length} declared label suffixes (${Object.keys(INSTANCE_OWNER_EDGE_TYPE_BY_LABEL_SUFFIX).join(', ')}); their owner edge is not guessed`);
			}
			return;
		}
		if (INSTANCE_OWNER_EDGE_TYPE_BY_LABEL_SUFFIX[suffixList[0]] !== oneRow.ownerEdgeType) {
			return;
		}
		measuredByStandard[oneRow.standardName] = { instanceCount: oneRow.instanceCount, ownerEdgeType: oneRow.ownerEdgeType, oneDeclarationInstanceCount: oneRow.oneDeclarationInstanceCount, oneOwnerInstanceCount: oneRow.oneOwnerInstanceCount };
		if (oneRow.oneDeclarationInstanceCount !== oneRow.instanceCount) {
			failureList.push(`${oneRow.standardName}: ${oneRow.instanceCount - oneRow.oneDeclarationInstanceCount} of ${oneRow.instanceCount} instance(s) lack exactly one HAS_INSTANCE from a DmeProperty of their standard`);
		}
		if (oneRow.oneOwnerInstanceCount !== oneRow.instanceCount) {
			failureList.push(`${oneRow.standardName}: ${oneRow.instanceCount - oneRow.oneOwnerInstanceCount} of ${oneRow.instanceCount} instance(s) lack exactly one incoming ${oneRow.ownerEdgeType} (their owner)`);
		}
	});
	declarationRowList.forEach((oneRow) => {
		measuredByStandard[oneRow.standardName] = { ...(measuredByStandard[oneRow.standardName] || {}), declarationCount: oneRow.declarationCount };
		if (oneRow.declarationWithOwnMatchEdgeCount > 0) {
			failureList.push(`${oneRow.standardName}: ${oneRow.declarationWithOwnMatchEdgeCount} declaration(s) with instances also carry a match edge of their own (their mappings would count twice)`);
		}
		if (oneRow.instanceCountMismatchCount > 0) {
			failureList.push(`${oneRow.standardName}: ${oneRow.instanceCountMismatchCount} declaration(s) record an instanceCount other than their HAS_INSTANCE out-degree`);
		}
	});
	const standardNameList = Object.keys(measuredByStandard).sort();
	return {
		checkName: 'instanceStructure',
		verdict: verdictOf(failureList),
		detail: failureList.length === 0
			? `${standardNameList.length} standard(s) with instances (${standardNameList.join(', ')}): every instance has one declaration and one owner; no declaration with instances carries its own match edge`
			: `FAILED — ${cappedText(failureList)}`,
		measuredByStandard,
	};
};

// codeListStructureRowFor — per standard from the two option Cyphers, compared with the frozen source census where one is
// declared; a standard with no declared census is NAMED as not compared, never silently passed as compared
const codeListStructureRowFor = ({ optionValueRowList, optionSetRowList, sourceCodeListCensusByStandard }) => {
	const failureList = [];
	const measuredByStandard = {};
	optionSetRowList.forEach((oneRow) => {
		measuredByStandard[oneRow.standardName] = { optionSetCount: oneRow.optionSetCount, emptyOptionSetCount: oneRow.emptyOptionSetCount, optionValueCount: 0, oneOptionSetValueCount: 0 };
	});
	optionValueRowList.forEach((oneRow) => {
		measuredByStandard[oneRow.standardName] = { optionSetCount: 0, emptyOptionSetCount: 0, ...(measuredByStandard[oneRow.standardName] || {}), optionValueCount: oneRow.optionValueCount, oneOptionSetValueCount: oneRow.oneOptionSetValueCount };
		if (oneRow.oneOptionSetValueCount !== oneRow.optionValueCount) {
			failureList.push(`${oneRow.standardName}: ${oneRow.optionValueCount - oneRow.oneOptionSetValueCount} of ${oneRow.optionValueCount} option value(s) lack exactly one owning option set of their standard`);
		}
	});
	const uncomparedList = [];
	Object.keys(measuredByStandard).sort().forEach((standardName) => {
		const sourceCensus = sourceCodeListCensusByStandard[standardName];
		if (!sourceCensus) {
			uncomparedList.push(standardName);
			return;
		}
		const measured = measuredByStandard[standardName];
		measured.sourceOptionSetCount = sourceCensus.optionSetCount;
		measured.sourceOptionValueCount = sourceCensus.optionValueCount;
		if (measured.optionSetCount !== sourceCensus.optionSetCount || measured.optionValueCount !== sourceCensus.optionValueCount) {
			failureList.push(`${standardName}: option sets ${measured.optionSetCount} / values ${measured.optionValueCount} in the graph, ${sourceCensus.optionSetCount} / ${sourceCensus.optionValueCount} in the source census (${sourceCensus.censusFilePath})`);
		}
	});
	const comparedCount = Object.keys(measuredByStandard).length - uncomparedList.length;
	const countText = Object.keys(measuredByStandard).sort().map((standardName) => `${standardName} ${measuredByStandard[standardName].optionSetCount}/${measuredByStandard[standardName].optionValueCount}`).join(', ');
	return {
		checkName: 'codeListStructure',
		verdict: verdictOf(failureList),
		detail: `${failureList.length === 0 ? 'every option value has one owning option set of its standard' : `FAILED — ${cappedText(failureList)}`}; sets/values ${countText}; ${comparedCount} standard(s) equal their frozen source census${uncomparedList.length ? `; not compared to a source census: ${uncomparedList.join(', ')}` : ''}`,
		measuredByStandard,
	};
};

// unreachedStableIdListFor — the content stableIds the reached list lacks, sorted (pure)
const unreachedStableIdListFor = ({ reachedStableIdList, contentStableIdList }) => {
	const reachedStableIdSet = new Set(reachedStableIdList);
	return contentStableIdList.filter((stableId) => !reachedStableIdSet.has(stableId)).sort();
};

// rootOwnershipRowFor — a VERDICT (PLAN G19): FAIL when any standard's root fails to reach one of its content nodes, naming
// the standard and its roles, and the orphans when unreachedStableIdListByStandard carries them
const rootOwnershipRowFor = ({ rootRoleRowList, unreachedStableIdListByStandard }) => {
	const orphanListByStandard = unreachedStableIdListByStandard || {};
	const measuredByStandard = {};
	rootRoleRowList.forEach((oneRow) => {
		const standardMeasure = measuredByStandard[oneRow.standardName] = measuredByStandard[oneRow.standardName] || { contentNodeCount: 0, unreachedNodeCount: 0, unreachedNodeCountByRole: {} };
		standardMeasure.contentNodeCount += oneRow.contentNodeCount;
		const unreachedCount = oneRow.contentNodeCount - oneRow.reachedNodeCount;
		if (unreachedCount > 0) {
			standardMeasure.unreachedNodeCount += unreachedCount;
			standardMeasure.unreachedNodeCountByRole[oneRow.role] = unreachedCount;
		}
	});
	const standardNameList = Object.keys(measuredByStandard).sort();
	const failureList = standardNameList
		.filter((standardName) => measuredByStandard[standardName].unreachedNodeCount > 0)
		.map((standardName) => {
			const measured = measuredByStandard[standardName];
			const orphanList = orphanListByStandard[standardName] || [];
			measured.unreachedStableIdSampleList = orphanList.slice(0, DETAIL_ITEM_CAP);
			return `${standardName}: ${measured.unreachedNodeCount} of ${measured.contentNodeCount} content node(s) unreached from its root (${Object.keys(measured.unreachedNodeCountByRole).map((role) => `${role} ${measured.unreachedNodeCountByRole[role]}`).join(', ')})${orphanList.length ? `: ${cappedText(orphanList)}` : ''}`;
		});
	const countText = standardNameList.map((standardName) => `${standardName} ${measuredByStandard[standardName].unreachedNodeCount}/${measuredByStandard[standardName].contentNodeCount}`).join(', ');
	return {
		checkName: 'rootOwnership',
		verdict: verdictOf(failureList),
		detail: failureList.length === 0
			? `every content node of ${standardNameList.length} standard(s) is reached from its root (unreached/content: ${countText})`
			: `FAILED — ${failureList.join(' | ')}`,
		measuredByStandard,
	};
};

// DME_TEXT_FIELD_CYPHER — per standard: its declaration nodes (graph-contract DME_TEXT_FIELD_RULE.declarationRoleList, as
// labels), how many carry the DME text field, and how many content nodes carry a source text without it
const DME_TEXT_FIELD_CYPHER = `
	MATCH (n:ForgedNode) WHERE n._source IS NOT NULL
	WITH n, any(oneLabel IN labels(n) WHERE oneLabel IN $dmeTextDeclarationRoleList) AS isDeclaration,
	     any(onePropertyName IN $dmeSourceTextPropertyNameList WHERE n[onePropertyName] IS NOT NULL) AS carriesSourceText,
	     n[$dmeTextPropertyName] IS NOT NULL AS carriesDmeText
	WHERE isDeclaration OR carriesSourceText
	RETURN n._source AS standardName,
	       count(CASE WHEN isDeclaration THEN 1 END) AS declarationNodeCount,
	       count(CASE WHEN isDeclaration AND carriesDmeText THEN 1 END) AS describedDeclarationCount,
	       count(CASE WHEN carriesSourceText AND NOT carriesDmeText THEN 1 END) AS sourceTextWithoutDmeTextCount
	ORDER BY standardName`;

const dmeTextFieldRowFor = ({ dmeTextRowList }) => {
	const textPropertyName = vocabulary.DME_TEXT_FIELD_RULE.textPropertyName;
	const failureList = dmeTextRowList
		.filter((oneRow) => (oneRow.declarationNodeCount > 0 && oneRow.describedDeclarationCount === 0) || oneRow.sourceTextWithoutDmeTextCount > 0)
		.map((oneRow) => `${oneRow.standardName}: ${oneRow.describedDeclarationCount} of ${oneRow.declarationNodeCount} declaration node(s) carry ${textPropertyName}; ${oneRow.sourceTextWithoutDmeTextCount} node(s) carry ${vocabulary.DME_TEXT_FIELD_RULE.sourceTextPropertyNameList.join('/')} without ${textPropertyName}`);
	const countText = dmeTextRowList.map((oneRow) => `${oneRow.standardName} ${oneRow.describedDeclarationCount}/${oneRow.declarationNodeCount}`).join(', ');
	return {
		checkName: 'dmeTextField',
		verdict: verdictOf(failureList),
		detail: failureList.length === 0
			? `every standard's text is in ${textPropertyName}, the field the DME reads (described/declaration nodes: ${countText})`
			: `FAILED — the DME reads ${textPropertyName} and would see no text: ${cappedText(failureList)}`,
		measuredByStandard: dmeTextRowList.reduce((soFar, oneRow) => ({ ...soFar, [oneRow.standardName]: { declarationNodeCount: oneRow.declarationNodeCount, describedDeclarationCount: oneRow.describedDeclarationCount, sourceTextWithoutDmeTextCount: oneRow.sourceTextWithoutDmeTextCount } }), {}),
	};
};

// FULLTEXT_INDEX_CYPHER — every FULLTEXT index the graph carries (the declaration is compared in JavaScript, so a second
// or a misdeclared index is named, never filtered away); FULLTEXT_COVERAGE_CYPHER — per standard and role, the nodes the
// declared vector slot's index searches and how many carry none of the fulltext properties (a blank string is none)
const FULLTEXT_INDEX_CYPHER = `SHOW INDEXES YIELD name, type, entityType, labelsOrTypes, properties, options WHERE type = 'FULLTEXT' RETURN name, entityType, labelsOrTypes, properties, options.indexConfig.\`fulltext.analyzer\` AS analyzer ORDER BY name`;
// ⟪guardFixes Build 5b⟫ the ownership census, grouped server-side into the rows ownershipRule.js judges (its grouping
// re-sorts each parentEdgeTypeList and merges the groups, so the order Cypher builds a list in does not split a group).
// Filing: every forged node (hub cards and the hub definition are outside the rule: they carry no parentId, T2 S4), its
// parent found by stableId (an index, replay-engine.js), the types of every edge from that parent to it, and the marks the
// judge tells a layer-block node by (StandardLayer, StandardBase, layerKey, layerVersion: ownershipRule.js SCOPE).
const OWNERSHIP_FILING_CYPHER = `
	MATCH (n:ForgedNode) WHERE NOT n:HubReference AND NOT n:HubDefinition
	OPTIONAL MATCH (p:ForgedNode) WHERE p.stableId = n.parentId AND NOT p:HubReference AND NOT p:HubDefinition
	WITH n, p, CASE WHEN p IS NULL THEN [] ELSE [(p)-[parentEdge]->(n) | type(parentEdge)] END AS parentEdgeTypeList
	RETURN n._source AS childStandardName, n.role AS childRole,
	       CASE WHEN n.parentId IS NULL THEN $parentIdAbsentState WHEN p IS NULL THEN $parentIdUnresolvedState ELSE $parentIdResolvedState END AS filingState,
	       p._source AS parentStandardName, p.role AS parentRole, parentEdgeTypeList,
	       $standardLayerLabel IN labels(n) AS standardLayerLabelled, $standardBaseLabel IN labels(n) AS standardBaseLabelled, n.layerKey AS layerKey, n.layerVersion AS layerVersion,
	       count(n) AS nodeCount, min(n.stableId) AS firstStableId`;
// Uses: every edge of a declared containment edge type whose source is not its target's parent; the first (child, source)
// pair of each group in stableId order names the group in a failure
const OWNERSHIP_USE_CYPHER = `
	MATCH (a:ForgedNode)-[useEdge]->(b:ForgedNode)
	WHERE type(useEdge) IN $containmentEdgeTypeList AND NOT a:HubReference AND NOT a:HubDefinition AND NOT b:HubReference AND NOT b:HubDefinition
	      AND (b.parentId IS NULL OR b.parentId <> a.stableId)
	WITH b._source AS childStandardName, b.role AS childRole, a._source AS sourceStandardName, a.role AS sourceRole, type(useEdge) AS edgeType, b.stableId AS childStableId, a.stableId AS sourceStableId
	ORDER BY childStableId, sourceStableId
	RETURN childStandardName, childRole, sourceStandardName, sourceRole, edgeType, count(*) AS edgeCount, head(collect(childStableId)) AS firstChildStableId, head(collect(sourceStableId)) AS firstSourceStableId`;

const FULLTEXT_COVERAGE_CYPHER = `
	MATCH (n:ForgedNode) WHERE n[$fulltextSearchedVectorSlotPropertyName] IS NOT NULL
	WITH n, any(onePropertyName IN $fulltextPropertyNameList WHERE n[onePropertyName] IS NOT NULL AND n[onePropertyName] <> '') AS covered
	RETURN n._source AS standardName, n.role AS role, count(n) AS searchedNodeCount, count(CASE WHEN NOT covered THEN 1 END) AS uncoveredNodeCount
	ORDER BY standardName, role`;

const fulltextIndexRowFor = ({ fulltextIndexRowList, fulltextCoverageRowList }) => {
	const declaration = vocabulary.fulltextIndexDeclaration();
	const declaredText = `:${declaration.label}(${declaration.propertyNameList.join(', ')}) analyzer ${declaration.analyzer}`;
	const indexTextOf = (oneRow) => `:${(oneRow.labelsOrTypes || []).join(':')}(${(oneRow.properties || []).join(', ')}) analyzer ${oneRow.analyzer}`;
	const failureList = [];
	const searchedNodeTotal = fulltextCoverageRowList.reduce((soFar, oneRow) => soFar + oneRow.searchedNodeCount, 0);
	// a graph with no vectors has no search at all (the DME refuses it, graphHasNoVectors); replay builds the fulltext index
	// beside the vectors, so such a graph carries none, and that is said, not failed
	if (searchedNodeTotal === 0 && fulltextIndexRowList.length === 0) {
		return { checkName: 'fulltextIndex', verdict: verdictOf([]), detail: `no FULLTEXT index and no vector-searched node: this graph carries no vectors, so it has no search leg of either kind (replay builds ${declaredText} beside the vectors)`, measured: { fulltextIndexNameList: [], searchedNodeTotal: 0, uncoveredNodeTotal: 0, uncoveredNodeCountByStandardAndRole: {} } };
	}
	if (fulltextIndexRowList.length !== 1) {
		failureList.push(`${fulltextIndexRowList.length} FULLTEXT index(es) [${fulltextIndexRowList.map((oneRow) => `${oneRow.name} ${indexTextOf(oneRow)}`).join('; ')}], not exactly one ${declaredText}`);
	}
	fulltextIndexRowList.forEach((oneRow) => {
		if (oneRow.entityType !== 'NODE' || indexTextOf(oneRow) !== declaredText) {
			failureList.push(`FULLTEXT index '${oneRow.name}' is ${oneRow.entityType} ${indexTextOf(oneRow)}, not the declared ${declaredText}`);
		}
		if (!`${oneRow.name}`.endsWith(declaration.indexNameSuffix)) {
			failureList.push(`FULLTEXT index '${oneRow.name}' is not named <graph>${declaration.indexNameSuffix}`);
		}
	});
	const uncoveredRowList = fulltextCoverageRowList.filter((oneRow) => oneRow.uncoveredNodeCount > 0);
	const uncoveredNodeTotal = uncoveredRowList.reduce((soFar, oneRow) => soFar + oneRow.uncoveredNodeCount, 0);
	const gapText = uncoveredRowList.length === 0
		? `every one of the ${searchedNodeTotal} node(s) the ${declaration.searchedVectorSlotPropertyName} vector index searches carries a fulltext property`
		: `GAP (reported, not failed): ${uncoveredNodeTotal} of ${searchedNodeTotal} vector-searched node(s) carry none of ${declaration.propertyNameList.join('/')}, so only the vector leg can find them — ${uncoveredRowList.map((oneRow) => `${oneRow.standardName} ${oneRow.role} ${oneRow.uncoveredNodeCount}/${oneRow.searchedNodeCount}`).join(', ')}`;
	return {
		checkName: 'fulltextIndex',
		verdict: verdictOf(failureList),
		detail: failureList.length === 0
			? `FULLTEXT index ${fulltextIndexRowList.map((oneRow) => oneRow.name).join(', ')} is the declared ${declaredText}; ${gapText}`
			: `FAILED — the keyword (BM25) leg is ${fulltextIndexRowList.length === 0 ? 'absent' : 'not as declared'}: ${cappedText(failureList)}; ${gapText}`,
		measured: { fulltextIndexNameList: fulltextIndexRowList.map((oneRow) => oneRow.name), searchedNodeTotal, uncoveredNodeTotal, uncoveredNodeCountByStandardAndRole: uncoveredRowList.reduce((soFar, oneRow) => ({ ...soFar, [`${oneRow.standardName} ${oneRow.role}`]: oneRow.uncoveredNodeCount }), {}) },
	};
};

// the neo4j-driver promise is met in exactly this one place; rows come back as plain objects with integers as numbers
const runCypher = (session, cypherText, cypherParameters, callback) => {
	session.run(cypherText, cypherParameters).then(
		(cypherResult) => callback('', cypherResult.records.map((oneRecord) => oneRecord.keys.reduce((soFar, columnName) => {
			const cellValue = oneRecord.get(columnName);
			return { ...soFar, [columnName]: cellValue && typeof cellValue.toNumber === 'function' ? cellValue.toNumber() : cellValue };
		}, {}))),
		(cypherError) => callback(`${moduleName}: ${cypherError.message}`),
	);
};

const CYPHER_PARAMETERS = Object.freeze({
	instanceRole: vocabulary.DME_ROLES.INSTANCE,
	propertyRole: vocabulary.DME_ROLES.PROPERTY,
	optionSetRole: vocabulary.DME_ROLES.OPTION_SET,
	optionValueRole: vocabulary.DME_ROLES.OPTION_VALUE,
	standardRootRole: vocabulary.DME_ROLES.STANDARD_ROOT,
	embedTextRole: vocabulary.DME_ROLES.EMBED_TEXT,
	ownerEdgeTypeList: Object.values(INSTANCE_OWNER_EDGE_TYPE_BY_LABEL_SUFFIX),
	dmeTextPropertyName: vocabulary.DME_TEXT_FIELD_RULE.textPropertyName,
	dmeTextDeclarationRoleList: vocabulary.DME_TEXT_FIELD_RULE.declarationRoleList.slice(),
	dmeSourceTextPropertyNameList: vocabulary.DME_TEXT_FIELD_RULE.sourceTextPropertyNameList.slice(),
	fulltextPropertyNameList: vocabulary.fulltextIndexDeclaration().propertyNameList.slice(),
	fulltextSearchedVectorSlotPropertyName: vocabulary.fulltextIndexDeclaration().searchedVectorSlotPropertyName,
	parentIdAbsentState: ownershipRule.FILING_STATE.ABSENT,
	parentIdUnresolvedState: ownershipRule.FILING_STATE.UNRESOLVED,
	parentIdResolvedState: ownershipRule.FILING_STATE.RESOLVED,
	standardLayerLabel: vocabulary.STANDARD_LAYER_LABEL,
	standardBaseLabel: ownershipRule.STANDARD_BASE_LABEL,
});

// each check: the Cyphers it reads (by the row-list name its row builder takes) and the builder
// rootOwnership's second read: for each standard its row found short, the orphans' stableIds, so the verdict names them
const unreachedStableIdListByStandardFor = ({ session, rowListByName }, callback) => {
	const shortStandardNameList = [...new Set(rowListByName.rootRoleRowList.filter((oneRow) => oneRow.contentNodeCount > oneRow.reachedNodeCount).map((oneRow) => oneRow.standardName))].sort();
	const unreachedStableIdListByStandard = {};
	const nextStandard = (standardIndex) => {
		if (standardIndex >= shortStandardNameList.length) {
			callback('', { unreachedStableIdListByStandard });
			return;
		}
		runCypher(session, ROOT_OWNERSHIP_STABLE_ID_CYPHER, { ...CYPHER_PARAMETERS, standardName: shortStandardNameList[standardIndex] }, (cypherError, rowList) => {
			if (cypherError) {
				callback(cypherError);
				return;
			}
			if (rowList.length !== 1) {
				callback(`${moduleName}: the orphan read for ${shortStandardNameList[standardIndex]} returned ${rowList.length} root row(s), not 1; its orphans are not named by guess`);
				return;
			}
			unreachedStableIdListByStandard[shortStandardNameList[standardIndex]] = unreachedStableIdListFor(rowList[0]);
			nextStandard(standardIndex + 1);
		});
	};
	nextStandard(0);
};

// ownershipRule's second read: the use rows, for the containment edge types the loaded declarations name (none loaded:
// no type, no row; the row then fails on the declaration refusal and the undeclared standards)
const ownershipUseRowListFor = ({ session, ownershipDeclarationLoad }, callback) => {
	const containmentEdgeTypeList = ownershipRule.containmentEdgeTypeListOf(ownershipDeclarationLoad.declarationByStandardName);
	runCypher(session, OWNERSHIP_USE_CYPHER, { ...CYPHER_PARAMETERS, containmentEdgeTypeList }, (cypherError, useRowList) => {
		if (cypherError) {
			callback(cypherError);
			return;
		}
		callback('', { useRowList });
	});
};
const ownershipRuleCheckRowFor = ({ filingRowList, useRowList, ownershipDeclarationLoad }) => ownershipRule.ownershipRuleRowFor({
	ownershipCensus: { filingRowList: ownershipRule.groupedFilingRowListOf(filingRowList), useRowList: ownershipRule.groupedUseRowListOf(useRowList) },
	declarationByStandardName: ownershipDeclarationLoad.declarationByStandardName,
	declarationRefusal: ownershipDeclarationLoad.refusal,
});

// each check: the Cyphers it reads (by the row-list name its row builder takes), an optional second read whose result
// joins the builder's arguments, and the builder
const CHECK_BY_NAME = Object.freeze({
	instanceStructure: { cypherByRowListName: { instanceRowList: INSTANCE_STRUCTURE_CYPHER, declarationRowList: DECLARATION_STRUCTURE_CYPHER }, rowFor: instanceStructureRowFor },
	codeListStructure: { cypherByRowListName: { optionValueRowList: OPTION_VALUE_STRUCTURE_CYPHER, optionSetRowList: OPTION_SET_STRUCTURE_CYPHER }, rowFor: codeListStructureRowFor },
	rootOwnership: { cypherByRowListName: { rootRoleRowList: ROOT_OWNERSHIP_CYPHER }, secondReadFor: unreachedStableIdListByStandardFor, rowFor: rootOwnershipRowFor },
	dmeTextField: { cypherByRowListName: { dmeTextRowList: DME_TEXT_FIELD_CYPHER }, rowFor: dmeTextFieldRowFor },
	fulltextIndex: { cypherByRowListName: { fulltextIndexRowList: FULLTEXT_INDEX_CYPHER, fulltextCoverageRowList: FULLTEXT_COVERAGE_CYPHER }, rowFor: fulltextIndexRowFor },
	ownershipRule: { cypherByRowListName: { filingRowList: OWNERSHIP_FILING_CYPHER }, secondReadFor: ownershipUseRowListFor, rowFor: ownershipRuleCheckRowFor },
});

const runGraphStructureCheck = ({ session, checkNameList, sourceCodeListCensusByStandard, ownershipDeclarationLoad } = {}, callback) => {
	const unknownCheckNameList = (checkNameList || []).filter((checkName) => !CHECK_BY_NAME[checkName]);
	if (!Array.isArray(checkNameList) || checkNameList.length === 0 || unknownCheckNameList.length > 0) {
		callback(`${moduleName}: checkNameList must name one or more of ${Object.keys(CHECK_BY_NAME).join(', ')}${unknownCheckNameList.length ? ` (unknown: ${unknownCheckNameList.join(', ')})` : ''}`);
		return;
	}
	if (!sourceCodeListCensusByStandard || typeof sourceCodeListCensusByStandard !== 'object') {
		callback(`${moduleName}: sourceCodeListCensusByStandard is REQUIRED — {} when no source census is to be compared (sourceCodeListCensusFor builds it)`);
		return;
	}
	// ⟪guardFixes Build 5b⟫ the ownership rule judges against the bundles' declarations: REQUIRED when it is asked for
	if (checkNameList.indexOf('ownershipRule') !== -1 && (!ownershipDeclarationLoad || typeof ownershipDeclarationLoad.declarationByStandardName !== 'object' || ownershipDeclarationLoad.declarationByStandardName === null || typeof ownershipDeclarationLoad.refusal !== 'string')) {
		callback(`${moduleName}: ownershipDeclarationLoad { declarationByStandardName, refusal } is REQUIRED when checkNameList names ownershipRule (ownershipDeclarationLoadFor builds it)`);
		return;
	}
	const checkRowList = [];
	const nextCheck = (checkIndex) => {
		if (checkIndex >= checkNameList.length) {
			callback('', checkRowList);
			return;
		}
		const { cypherByRowListName, secondReadFor, rowFor } = CHECK_BY_NAME[checkNameList[checkIndex]];
		const rowListNameList = Object.keys(cypherByRowListName);
		const rowListByName = {};
		const nextCypher = (cypherIndex) => {
			if (cypherIndex >= rowListNameList.length) {
				if (secondReadFor === undefined) {
					checkRowList.push(rowFor({ ...rowListByName, sourceCodeListCensusByStandard, ownershipDeclarationLoad }));
					nextCheck(checkIndex + 1);
					return;
				}
				secondReadFor({ session, rowListByName, ownershipDeclarationLoad }, (secondReadError, secondReadResult) => {
					if (secondReadError) {
						callback(`${checkNameList[checkIndex]}: ${secondReadError}`);
						return;
					}
					checkRowList.push(rowFor({ ...rowListByName, ...secondReadResult, sourceCodeListCensusByStandard, ownershipDeclarationLoad }));
					nextCheck(checkIndex + 1);
				});
				return;
			}
			runCypher(session, cypherByRowListName[rowListNameList[cypherIndex]], CYPHER_PARAMETERS, (cypherError, rowList) => {
				if (cypherError) {
					callback(`${checkNameList[checkIndex]}: ${cypherError}`);
					return;
				}
				rowListByName[rowListNameList[cypherIndex]] = rowList;
				nextCypher(cypherIndex + 1);
			});
		};
		nextCypher(0);
	};
	nextCheck(0);
};

// sourceCodeListCensusFor — the frozen source census of every standard whose FAMILY declares a rule, read from the forge
// tree; a declared census file that is absent or lacks a declared field is a refusal by name, never a skipped comparison
const fieldAt = (parsedCensus, fieldPathText) => fieldPathText.split('.').reduce((soFar, fieldName) => (soFar === undefined || soFar === null ? undefined : soFar[fieldName]), parsedCensus);
const parsedCensusFileFor = (censusFilePath) => {
	try {
		return { parsedCensus: JSON.parse(fs.readFileSync(censusFilePath, 'utf8')) };
	} catch (parseError) {
		return { parseError: parseError.message };
	}
};
const sourceCodeListCensusFor = ({ treeRootPath, standardDefinitionRowList }) => {
	const sourceCodeListCensusByStandard = {};
	const refusalList = [];
	standardDefinitionRowList.forEach(({ sourceKey, standardKey, standardFamily }) => {
		const censusRule = CODE_LIST_SOURCE_CENSUS_RULE_BY_STANDARD_FAMILY[standardFamily];
		if (!censusRule) {
			return;
		}
		const censusFilePath = path.join(treeRootPath, censusRule.censusFilePathTemplate.replace('<standardKey>', standardKey));
		if (!fs.existsSync(censusFilePath)) {
			refusalList.push(`${sourceKey}: family ${standardFamily} declares a source census at ${censusFilePath}, which is absent`);
			return;
		}
		// ⟪guardFixes Build 1a, R12-B10⟫ the census is read at every build now (forge-census-gate.js): a file that does not parse
		// is a refusal by name, translated at this boundary, never a throw through the build's callback chain
		const censusRead = parsedCensusFileFor(censusFilePath);
		if (censusRead.parseError) {
			refusalList.push(`${sourceKey}: ${censusFilePath} does not parse (${censusRead.parseError})`);
			return;
		}
		const parsedCensus = censusRead.parsedCensus;
		const sumOf = (fieldPathList) => fieldPathList.reduce((soFar, fieldPathText) => (Number.isInteger(fieldAt(parsedCensus, fieldPathText)) && soFar !== null ? soFar + fieldAt(parsedCensus, fieldPathText) : null), 0);
		const optionSetCount = sumOf(censusRule.optionSetCountFieldPathList);
		const optionValueCount = sumOf(censusRule.optionValueCountFieldPathList);
		if (optionSetCount === null || optionValueCount === null) {
			refusalList.push(`${sourceKey}: ${censusFilePath} lacks an integer at one of ${censusRule.optionSetCountFieldPathList.concat(censusRule.optionValueCountFieldPathList).join(', ')}`);
			return;
		}
		sourceCodeListCensusByStandard[sourceKey] = { optionSetCount, optionValueCount, censusFilePath: path.relative(treeRootPath, censusFilePath) };
	});
	return { sourceCodeListCensusByStandard, refusal: refusalList.length ? `${moduleName}: ${refusalList.join(' | ')}` : '' };
};

// ownershipDeclarationLoadFor — the bundles' ownership declarations, by the graph's own standard roots (sourceKey is the
// standard's _source, standardKey its bundle directory); an absent or malformed one is in refusal, judged by the row
const ownershipDeclarationLoadFor = ({ treeRootPath, standardDefinitionRowList }) => ownershipRule.declarationsFor({
	treeRootPath,
	rootRowList: standardDefinitionRowList.map(({ sourceKey, standardKey }) => ({ standardName: sourceKey, standardKey })),
});

module.exports = {
	moduleName,
	PASS_VERDICT: vocabulary.BUILD_ATTESTATION_VERDICT.PASS,
	INSTANCE_OWNER_EDGE_TYPE_BY_LABEL_SUFFIX,
	CODE_LIST_SOURCE_CENSUS_RULE_BY_STANDARD_FAMILY,
	INSTANCE_STRUCTURE_CYPHER,
	DECLARATION_STRUCTURE_CYPHER,
	OPTION_VALUE_STRUCTURE_CYPHER,
	OPTION_SET_STRUCTURE_CYPHER,
	ROOT_OWNERSHIP_CYPHER,
	ROOT_OWNERSHIP_STABLE_ID_CYPHER,
	DME_TEXT_FIELD_CYPHER,
	FULLTEXT_INDEX_CYPHER,
	FULLTEXT_COVERAGE_CYPHER,
	OWNERSHIP_FILING_CYPHER,
	OWNERSHIP_USE_CYPHER,
	instanceStructureRowFor,
	codeListStructureRowFor,
	rootOwnershipRowFor,
	unreachedStableIdListFor,
	dmeTextFieldRowFor,
	fulltextIndexRowFor,
	ownershipRuleCheckRowFor,
	runGraphStructureCheck,
	sourceCodeListCensusFor,
	ownershipDeclarationLoadFor,
};
