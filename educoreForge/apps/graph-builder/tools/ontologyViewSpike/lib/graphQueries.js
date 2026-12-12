'use strict';

// graphQueries.js — the Cypher the spike asks of the graph, built from the view rule where the rule names the graph's terms
// (edge types, property names), and the readers that turn each answer's rows into the exporters' row objects. Every statement
// is READ ONLY (MATCH / OPTIONAL MATCH / WITH / RETURN): no CREATE, MERGE, SET, DELETE, REMOVE, CALL or LOAD, which
// readOnlyRefusalOf checks before a statement leaves this module.
//
// The identity statements state rules 3 and 4 as one grouped query: two non-term meanings are the same identity when they
// share hub, hub version, domain, property, values and qualifiers (sorted; RANGE is not part of the identity, as in the
// SPARQL constraint edc:MeaningIdentityShape-nonTerm); two term meanings when they share hub, hub version and term.

const path = require('path');
const viewRulesLib = require(path.join(__dirname, 'viewRules'));
const { cypherStringOf } = require(path.join(__dirname, 'graphReader'));

const WRITE_CLAUSE_PATTERN = /\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|CALL|LOAD|FOREACH|DROP)\b/i;
const readOnlyRefusalOf = (cypherText) => (WRITE_CLAUSE_PATTERN.test(cypherText) ? `graphQueries REFUSED: the statement carries ${cypherText.match(WRITE_CLAUSE_PATTERN)[0]}; the spike only reads` : undefined);

// the claim-edge properties the exporters read: every edgeProperty carrier's propertyName, plus judgedSubjectStableId
const claimPropertyNameListOf = (viewRules) => [...new Set(viewRules.ruleList.filter((oneRow) => oneRow.carrier.carrierKind === 'edgeProperty').map((oneRow) => oneRow.carrier.propertyName).concat(['judgedSubjectStableId', viewRulesLib.rowFor(viewRules, 'edc:relation').carrier.declaredCorrespondence.sourcePredicatePropertyName]))].sort();

const assertionEdgeTypeListOf = (viewRules) => viewRulesLib.rowFor(viewRules, 'edc:Assertion').carrier.edgeTypeList;
const bridgeEdgeTypeListOf = (viewRules) => viewRulesLib.rowFor(viewRules, 'edc:reportsJudgment').carrier.onlyForEdgeTypeList;
const cypherListOf = (textList) => `[${textList.map(cypherStringOf).join(', ')}]`;

const makeGraphQueries = (viewRules) => {
	const claimPropertyNameList = claimPropertyNameListOf(viewRules);
	const assertionEdgeTypeList = assertionEdgeTypeListOf(viewRules);
	const bridgeEdgeTypeList = bridgeEdgeTypeListOf(viewRules);
	const externalReferenceRoleValue = viewRulesLib.rowFor(viewRules, 'edc:ExternalReferenceElement').carrier.roleValue;
	const clueRow = viewRulesLib.rowFor(viewRules, 'edc:GraphClue');

	const statementByName = {
		standardVersionList: () => 'MATCH (d:StandardDefinition) RETURN d.sourceKey, d.version ORDER BY d.sourceKey',
		hubList: () => 'MATCH (h:HubDefinition) RETURN h.hubName, h.version ORDER BY h.hubName',
		meaningCount: () => 'MATCH (m:HubReference) RETURN count(m)',
		claimCountByEdgeType: () => `MATCH ()-[e]->() WHERE type(e) IN ${cypherListOf(assertionEdgeTypeList)} RETURN type(e), count(e), count(e.assertionId) ORDER BY type(e)`,
		meaningPage: (afterOrderText, pageRowLimit) => [
			`MATCH (m:ForgedNode:HubReference) WHERE m.stableId > ${cypherStringOf(afterOrderText)}`,
			`WITH m ORDER BY m.stableId LIMIT ${pageRowLimit}`,
			'OPTIONAL MATCH (m)-[:IN_HUB]->(h:HubDefinition)',
			'WITH m, collect([h.hubName, h.version]) AS inHubList',
			'OPTIONAL MATCH (m)-[s]->(t) WHERE type(s) <> \'IN_HUB\'',
			'RETURN m.stableId AS meaningStableId, m.referenceTier, m.propertyName, m.addressSignature, inHubList, collect([type(s), t.stableId, t._source, t.role]) AS outEdgeList',
			'ORDER BY meaningStableId',
		].join('\n'),
		claimPage: (afterOrderText, pageRowLimit) => [
			`MATCH (s)-[e]->(o) WHERE type(e) IN ${cypherListOf(assertionEdgeTypeList)} AND e.assertionId > ${cypherStringOf(afterOrderText)}`,
			`WITH s, e, o ORDER BY e.assertionId LIMIT ${pageRowLimit}`,
			'OPTIONAL MATCH (j:ForgedNode {stableId: e.judgedSubjectStableId})',
			`RETURN e.assertionId AS assertionId, type(e), [s.stableId, s._source, s.role], [o.stableId, o._source, o.role, 'HubReference' IN labels(o)], [${claimPropertyNameList.map((propertyName) => `e.${propertyName}`).join(', ')}], [j.stableId, j._source, j.role]`,
			'ORDER BY assertionId',
		].join('\n'),
		// Phase 1b: the elements two shapes need with their names: every external reference (edc:ExternalReferenceShape),
		// and every element some meaning's property slot points at (edc:DenormalizedPropertyNameShape). Keyset on
		// _source + ' ' + stableId, because a stableId alone is not unique across standards.
		elementPage: (afterOrderText, pageRowLimit, propertySlotEdgeTypeList) => [
			'MATCH (n:ForgedNode) WHERE NOT n:HubReference',
			`AND n._source + ' ' + n.stableId > ${cypherStringOf(afterOrderText)}`,
			`AND (n.role = ${cypherStringOf(externalReferenceRoleValue)} OR EXISTS { MATCH (:HubReference)-[s]->(n) WHERE type(s) IN ${cypherListOf(propertySlotEdgeTypeList)} })`,
			`WITH n, n._source + ' ' + n.stableId AS elementOrderText ORDER BY elementOrderText LIMIT ${pageRowLimit}`,
			'RETURN elementOrderText, n.stableId, n._source, n.role, n.name',
			'ORDER BY elementOrderText',
		].join('\n'),
		// Phase 1b, edc:ElementShape: EVERY node with an element role (the view rule's role values), keyset as elementPage
		allElementPage: (afterOrderText, pageRowLimit) => [
			`MATCH (n:ForgedNode) WHERE n.role IN ${cypherListOf(Object.keys(viewRulesLib.roleClassIriByRoleValueOf(viewRules)).sort())}`,
			`AND n._source + ' ' + n.stableId > ${cypherStringOf(afterOrderText)}`,
			`WITH n, n._source + ' ' + n.stableId AS elementOrderText ORDER BY elementOrderText LIMIT ${pageRowLimit}`,
			'RETURN elementOrderText, n.stableId, n._source, n.role, n.name',
			'ORDER BY elementOrderText',
		].join('\n'),
		// the graph's clues (edc:GraphClue), with the three properties edc:GraphClueShape reads, as the view rule names them
		graphClueList: () => `MATCH (u:${clueRow.carrier.nodeLabel}) RETURN u.stableId, ${['edc:question', 'edc:query', 'edc:caveat'].map((termCurie) => `u.${viewRulesLib.rowFor(viewRules, termCurie).carrier.propertyName}`).join(', ')} ORDER BY u.stableId LIMIT 5000`,
		judgedPairCounts: () => [
			`MATCH (s)-[e]->(m:HubReference) WHERE type(e) IN ${cypherListOf(bridgeEdgeTypeList)}`,
			'WITH coalesce(e.judgedSubjectStableId, s.stableId) AS judgedSubjectStableId, m.stableId AS meaningStableId, collect(DISTINCT type(e)) AS relationList, collect(DISTINCT e.judgeIdentity) AS judgeList, collect(DISTINCT e.decisionBlockHash) AS blockList',
			'RETURN count(*) AS judgedPairCount, sum(CASE WHEN size(relationList) > 1 THEN 1 ELSE 0 END), sum(CASE WHEN size(judgeList) > 1 THEN 1 ELSE 0 END), sum(CASE WHEN size(blockList) > 1 THEN 1 ELSE 0 END)',
		].join('\n'),
		identityGrouped: (sampleSize) => [
			sampleSize === undefined ? 'MATCH (m:HubReference)' : `MATCH (m:HubReference) WITH m ORDER BY m.addressSignature LIMIT ${sampleSize}`,
			'MATCH (m)-[:IN_HUB]->(h:HubDefinition)',
			'OPTIONAL MATCH (m)-[s]->(t) WHERE type(s) IN [\'HAS_\' + h.hubName + \'_DOMAIN\', \'HAS_\' + h.hubName + \'_PROPERTY\', \'HAS_\' + h.hubName + \'_VALUE\', \'HAS_\' + h.hubName + \'_QUALIFIER\', \'HAS_\' + h.hubName + \'_TERM\']',
			'WITH m, h, type(s) AS slotEdgeType, t.stableId AS fillerStableId ORDER BY slotEdgeType, fillerStableId',
			'WITH m, h, collect(slotEdgeType + \'=\' + fillerStableId) AS slotFillerList',
			'WITH m.referenceTier = \'term\' AS isTerm, h.hubName + \'@\' + h.version + \'#\' + reduce(joined = \'\', slotFiller IN slotFillerList | joined + \'|\' + slotFiller) AS identityText, collect(m.stableId) AS meaningStableIdList',
			'RETURN isTerm, count(*) AS identityCount, sum(size(meaningStableIdList)) AS meaningCount, collect(CASE WHEN size(meaningStableIdList) > 1 THEN meaningStableIdList END) AS duplicateGroupList',
			'ORDER BY isTerm',
		].join('\n'),
		identitySampleMemberList: (sampleSize) => `MATCH (m:HubReference) WITH m ORDER BY m.addressSignature LIMIT ${sampleSize} RETURN collect(m.stableId)`,
	};

	const statementFor = (statementName, ...argumentList) => {
		if (!statementByName[statementName]) {
			return { error: `graphQueries REFUSED: no statement named ${JSON.stringify(statementName)}` };
		}
		const cypherText = statementByName[statementName](...argumentList);
		const refusal = readOnlyRefusalOf(cypherText);
		return refusal ? { error: refusal } : { cypherText };
	};

	const meaningRowOf = (pageRow) => ({
		stableId: pageRow[0],
		referenceTier: pageRow[1],
		propertyName: pageRow[2],
		addressSignature: pageRow[3],
		inHubList: pageRow[4].filter((oneHub) => oneHub[0] !== null).map((oneHub) => ({ hubName: oneHub[0], version: oneHub[1] })),
		outEdgeList: pageRow[5].filter((oneEdge) => oneEdge[0] !== null).map((oneEdge) => ({ edgeType: oneEdge[0], targetStableId: oneEdge[1], targetSource: oneEdge[2], targetRole: oneEdge[3] })),
	});

	const claimRowOf = (pageRow) => {
		const edgePropertyByName = {};
		claimPropertyNameList.forEach((propertyName, propertyIndex) => {
			if (pageRow[4][propertyIndex] !== null) {
				edgePropertyByName[propertyName] = pageRow[4][propertyIndex];
			}
		});
		return {
			assertionId: pageRow[0],
			edgeType: pageRow[1],
			startNode: { stableId: pageRow[2][0], source: pageRow[2][1], role: pageRow[2][2] },
			endNode: { stableId: pageRow[3][0], source: pageRow[3][1], role: pageRow[3][2], isMeaning: pageRow[3][3] === true },
			edgePropertyByName,
			judgedSubjectNode: pageRow[5][0] === null ? null : { stableId: pageRow[5][0], source: pageRow[5][1], role: pageRow[5][2] },
		};
	};

	const elementRowOf = (pageRow) => ({ stableId: pageRow[1], source: pageRow[2], role: pageRow[3], name: pageRow[4] });
	const graphClueRowOf = (answerRow) => ({ stableId: answerRow[0], question: answerRow[1], query: answerRow[2], caveat: answerRow[3] });

	return { statementFor, meaningRowOf, claimRowOf, elementRowOf, graphClueRowOf, claimPropertyNameList, assertionEdgeTypeList, bridgeEdgeTypeList };
};

// identityAgreementOf — the grouped query's verdict against the shape's on the same sample: the set of meanings each calls a
// duplicate must be the same set (both empty is agreement; one empty and one not is disagreement, named).
const identityAgreementOf = ({ groupedDuplicateGroupList, shapeViolatingFocusIriList, meaningIriOfStableId }) => {
	const groupedSet = new Set();
	groupedDuplicateGroupList.forEach((oneGroup) => oneGroup.forEach((stableId) => groupedSet.add(meaningIriOfStableId(stableId))));
	const shapeSet = new Set(shapeViolatingFocusIriList);
	const onlyGroupedList = [...groupedSet].filter((iri) => !shapeSet.has(iri));
	const onlyShapeList = [...shapeSet].filter((iri) => !groupedSet.has(iri));
	return { agrees: onlyGroupedList.length === 0 && onlyShapeList.length === 0, groupedCount: groupedSet.size, shapeCount: shapeSet.size, onlyGroupedList, onlyShapeList };
};

// localIdentityGroupingOf — the grouped query's rule applied to exported meaning rows on this machine: a second witness to the
// server's grouping, built from the same rule (hub@version, then the sorted slot=filler list over DOMAIN, PROPERTY, VALUE,
// QUALIFIER and TERM; RANGE is not identity). Returns the same shape the grouped query returns, per isTerm.
const IDENTITY_SLOT_SUFFIX_LIST = ['_DOMAIN', '_PROPERTY', '_VALUE', '_QUALIFIER', '_TERM'];
const localIdentityGroupingOf = (meaningRowList) => {
	const groupByIsTerm = { true: new Map(), false: new Map() };
	meaningRowList.forEach((oneMeaning) => oneMeaning.inHubList.forEach((oneHub) => {
		const slotEdgeTypeSet = new Set(IDENTITY_SLOT_SUFFIX_LIST.map((suffix) => `HAS_${oneHub.hubName}${suffix}`));
		const slotFillerList = oneMeaning.outEdgeList.filter((oneEdge) => slotEdgeTypeSet.has(oneEdge.edgeType)).map((oneEdge) => [oneEdge.edgeType, oneEdge.targetStableId]).sort((left, right) => (left[0] === right[0] ? (left[1] < right[1] ? -1 : left[1] > right[1] ? 1 : 0) : (left[0] < right[0] ? -1 : 1))).map((pair) => `${pair[0]}=${pair[1]}`);
		const identityText = `${oneHub.hubName}@${oneHub.version}#${slotFillerList.map((slotFiller) => `|${slotFiller}`).join('')}`;
		const groupMap = groupByIsTerm[oneMeaning.referenceTier === 'term'];
		groupMap.set(identityText, (groupMap.get(identityText) || []).concat([oneMeaning.stableId]));
	}));
	return [false, true].map((isTerm) => {
		const groupList = [...groupByIsTerm[isTerm].values()];
		return { isTerm, identityCount: groupList.length, meaningCount: groupList.reduce((soFar, oneGroup) => soFar + oneGroup.length, 0), duplicateGroupList: groupList.filter((oneGroup) => oneGroup.length > 1) };
	});
};

module.exports = { makeGraphQueries, identityAgreementOf, localIdentityGroupingOf, readOnlyRefusalOf };
