'use strict';
// identityGrouping.js — the identity rule as ONE grouped statement, and its agreement with the identity shape (educoreOntologyForge
// Phase 6, work order Phase 6 item 2). The shape (edc:MeaningIdentityShape) compares meanings pairwise in SPARQL, which no machine
// here can do over 131,835 meanings; the grouped statement asks the graph instead: every meaning keyed by its hub and the elements
// filling its identity slots, a group of two or more being a duplicate. The two are held to each other on a fixed sample, where
// both can run: they must name the same meanings, or the stage fails.
//
// PURE AND SYNCHRONOUS. Every name in the statement comes from the view rule (lib/graph-view): the meaning and hub labels, the
// in-hub edge, the slot edge templates and their {HUB} placeholder, the stored kind and its term notation, the element's id.
// Which slots are identity is read from the shape's own term use (identityRule.json names the shape), never typed here.
//
//   identityStatementOf({ viewRule, graphNames, identityRule, sampleSize }) → { cypherText } | { refusalText }
//       sampleSize null: every meaning; a whole number: the first sampleSize meanings in the sample order graph-view uses
//   identityGroupingOf({ answerRowList }) → { refusalText } | { meaningCount, termMeaningCount, nonTermMeaningCount, identityCount,
//                                                                duplicateGroupList, duplicatedMeaningIdList }
//   identityAgreementOf({ sampleGrouping, identityShapeRun }) → '' when the statement and the shape agree, else what differs
//
// The returned row of the statement is [isTerm, identityCount, meaningCount, duplicateGroupList], one row per value of isTerm.
const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const path = require('path');
// the term-meaning notation and the sample order are graph-view's export plan, so the sample here is the sample the view exports
const { EXPORT_PLAN } = require(path.join(__dirname, '..', '..', 'graph-view', 'graph-view'));
const EDGE_CARRIER_KIND = 'edge';
const isWholeNumber = (candidate) => Number.isInteger(candidate) && candidate > 0;
const cypherStringOf = (plainText) => `'${String(plainText).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

// a slot edge template ('HAS_{HUB}_DOMAIN') as a Cypher expression over the hub variable ('HAS_' + h.hubName + '_DOMAIN')
const templateExpressionOf = ({ edgeTypeTemplate, placeholderByName, hubNodeLabel, hubVariableName }) => {
	const placeholderNameList = Object.keys(placeholderByName).filter((placeholderName) => edgeTypeTemplate.indexOf(placeholderName) !== -1);
	if (placeholderNameList.length !== 1) {
		return { refusalText: `${moduleName} REFUSED: slot edge template ${edgeTypeTemplate} names ${placeholderNameList.length} placeholders; an identity slot names exactly one, its hub` };
	}
	const placeholder = placeholderByName[placeholderNameList[0]];
	if (placeholder.nodeLabel !== hubNodeLabel) {
		return { refusalText: `${moduleName} REFUSED: slot edge template ${edgeTypeTemplate} fills ${placeholderNameList[0]} from ${placeholder.nodeLabel}, not from the hub (${hubNodeLabel})` };
	}
	const pieceList = edgeTypeTemplate.split(placeholderNameList[0]);
	return { expressionText: pieceList.map(cypherStringOf).join(` + ${hubVariableName}.${placeholder.propertyName} + `) };
};

const identityStatementOf = ({ viewRule, graphNames, identityRule, sampleSize } = {}) => {
	if (!viewRule || !graphNames || !identityRule) {
		return { refusalText: `${moduleName} REFUSED: identityStatementOf needs viewRule, graphNames and identityRule` };
	}
	if (sampleSize !== null && !isWholeNumber(sampleSize)) {
		return { refusalText: `${moduleName} REFUSED: sampleSize is ${JSON.stringify(sampleSize)}; null (every meaning) or a whole number, no default` };
	}
	const identityShapeIri = viewRule.iriOf(identityRule.identityShapeCurie);
	if (viewRule.activeShapeIriList.indexOf(identityShapeIri) === -1) {
		return { refusalText: `${moduleName} REFUSED: ${identityRule.identityShapeCurie} is no active shape of this ontology, so the identity rule has no slots` };
	}
	const placeholderNameList = Object.keys(graphNames.placeholderByName);
	const slotRowList = viewRule.rowList
		.filter((oneRow) => oneRow.termKind === 'property' && oneRow.usedByShapeIriList.indexOf(identityShapeIri) !== -1 && oneRow.carrier.carrierKind === EDGE_CARRIER_KIND)
		.filter((oneRow) => oneRow.carrier.edgeTypeList.some((edgeTypeTemplate) => placeholderNameList.some((placeholderName) => edgeTypeTemplate.indexOf(placeholderName) !== -1)))
		.sort((rowOne, rowTwo) => rowOne.firstLineNumber - rowTwo.firstLineNumber);
	if (slotRowList.length === 0) {
		return { refusalText: `${moduleName} REFUSED: ${identityRule.identityShapeCurie} uses no property carried as a hub-named edge; there is no identity to group by` };
	}
	const meaning = graphNames.meaning;
	const hub = graphNames.hub;
	const kindRow = meaning.nodePropertyRowList.find((oneRow) => oneRow.carrier.storedAs === 'notation');
	const termNotation = (viewRule.rowOf(EXPORT_PLAN.identitySample.termMeaningCurie) || {}).carrier;
	if (!kindRow || !termNotation || typeof termNotation.notation !== 'string') {
		return { refusalText: `${moduleName} REFUSED: the view rule gives no stored kind for a meaning, or no notation for a term meaning` };
	}
	const expressionList = [];
	for (const oneRow of slotRowList) {
		for (const edgeTypeTemplate of oneRow.carrier.edgeTypeList) {
			const made = templateExpressionOf({ edgeTypeTemplate, placeholderByName: graphNames.placeholderByName, hubNodeLabel: hub.nodeLabel, hubVariableName: 'h' });
			if (made.refusalText) {
				return made;
			}
			expressionList.push(made.expressionText);
		}
	}
	const fillerIdName = graphNames.element.elementStableIdPropertyName;
	const hubIdentityExpression = hub.partNameList.map((partName) => `h.${partName}`).join(` + ${cypherStringOf(identityRule.hubIdentitySeparatorText)} + `);
	const cypherText = [
		sampleSize === null ? `MATCH (m:${meaning.nodeLabel})` : `MATCH (m:${meaning.nodeLabel}) WITH m ORDER BY m.${meaning.sampleOrderPropertyName} LIMIT ${sampleSize}`,
		`MATCH (m)-[:${graphNames.inHub.edgeType}]->(h:${hub.nodeLabel})`,
		`OPTIONAL MATCH (m)-[s]->(t) WHERE type(s) IN [${expressionList.join(', ')}]`,
		`WITH m, h, type(s) AS slotEdgeType, t.${fillerIdName} AS fillerStableId ORDER BY slotEdgeType, fillerStableId`,
		`WITH m, h, collect(slotEdgeType + '=' + fillerStableId) AS slotFillerList`,
		`WITH m.${kindRow.carrier.propertyName} = ${cypherStringOf(termNotation.notation)} AS isTerm, ${hubIdentityExpression} + ${cypherStringOf(identityRule.slotListSeparatorText)} + reduce(joined = '', slotFiller IN slotFillerList | joined + ${cypherStringOf(identityRule.slotFillerSeparatorText)} + slotFiller) AS identityText, collect(m.${meaning.iriPropertyName}) AS meaningIdList`,
		'RETURN isTerm, count(*) AS identityCount, sum(size(meaningIdList)) AS meaningCount, collect(CASE WHEN size(meaningIdList) > 1 THEN meaningIdList END) AS duplicateGroupList',
		'ORDER BY isTerm',
	].join('\n');
	return { cypherText, slotCurieList: slotRowList.map((oneRow) => oneRow.curie) };
};

const identityGroupingOf = ({ answerRowList } = {}) => {
	const malformed = !Array.isArray(answerRowList) || answerRowList.some((oneRow) => !Array.isArray(oneRow) || oneRow.length !== 4 || typeof oneRow[0] !== 'boolean' || !Number.isInteger(oneRow[1]) || !Number.isInteger(oneRow[2]) || !Array.isArray(oneRow[3]));
	if (malformed) {
		return { refusalText: `${moduleName} REFUSED: the identity statement's answer is not rows of [isTerm, identityCount, meaningCount, duplicateGroupList]: ${JSON.stringify(answerRowList).slice(0, 300)}` };
	}
	const isTermList = answerRowList.map((oneRow) => oneRow[0]);
	if (new Set(isTermList).size !== isTermList.length) {
		return { refusalText: `${moduleName} REFUSED: the identity statement answered isTerm ${JSON.stringify(isTermList)}; at most one row each` };
	}
	const rowOf = (isTerm) => answerRowList.find((oneRow) => oneRow[0] === isTerm) || [isTerm, 0, 0, []];
	const duplicateGroupList = answerRowList.reduce((soFar, oneRow) => soFar.concat(oneRow[3].map((oneGroup) => oneGroup.slice().sort())), []).sort((groupOne, groupTwo) => (groupOne[0] < groupTwo[0] ? -1 : 1));
	return {
		meaningCount: rowOf(true)[2] + rowOf(false)[2],
		termMeaningCount: rowOf(true)[2],
		nonTermMeaningCount: rowOf(false)[2],
		identityCount: rowOf(true)[1] + rowOf(false)[1],
		duplicateGroupList,
		duplicatedMeaningIdList: duplicateGroupList.reduce((soFar, oneGroup) => soFar.concat(oneGroup), []).sort(),
	};
};

// the shape and the statement over the SAME sample: the shape must have checked every sampled meaning, and the meanings it reports
// must be exactly the meanings the statement puts in a group of two or more
const identityAgreementOf = ({ sampleGrouping, identityShapeRun } = {}) => {
	if (!sampleGrouping || !identityShapeRun || !Array.isArray(identityShapeRun.violationList)) {
		return `${moduleName}: the agreement check needs the sample's grouping and the identity shape's run on the same sample`;
	}
	const reportedIdList = [...new Set(identityShapeRun.violationList.map((oneViolation) => oneViolation.focusNode))].sort();
	const differenceList = [];
	if (identityShapeRun.focusNodeCount !== sampleGrouping.meaningCount) {
		differenceList.push(`the shape checked ${identityShapeRun.focusNodeCount} meanings and the statement grouped ${sampleGrouping.meaningCount}`);
	}
	const onlyShapeList = reportedIdList.filter((meaningId) => sampleGrouping.duplicatedMeaningIdList.indexOf(meaningId) === -1);
	const onlyStatementList = sampleGrouping.duplicatedMeaningIdList.filter((meaningId) => reportedIdList.indexOf(meaningId) === -1);
	if (onlyShapeList.length) {
		differenceList.push(`${onlyShapeList.length} meaning(s) the shape reports and the statement does not group, e.g. ${onlyShapeList.slice(0, 3).join(', ')}`);
	}
	if (onlyStatementList.length) {
		differenceList.push(`${onlyStatementList.length} meaning(s) the statement groups and the shape does not report, e.g. ${onlyStatementList.slice(0, 3).join(', ')}`);
	}
	return differenceList.join('; ');
};

module.exports = { identityStatementOf, identityGroupingOf, identityAgreementOf, moduleName };
