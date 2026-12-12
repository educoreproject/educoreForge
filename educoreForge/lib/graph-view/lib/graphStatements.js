'use strict';

// graphStatements.js — the graph's names, resolved from the view rule, and the READ-ONLY Cypher statements graph-view asks
// (graph-view, Phase 5). PURE and synchronous. Every label, edge type and property name in a statement comes from the view
// rule (the Turtle, or the supplement where 0.4 is silent); the one name that is the build's own and not the ontology's is
// the forged-node label, read from lib/vocabulary (NODE_LABELS.FORGED_NODE): it keeps build-record nodes out of the view.
// Each statement's text is the spike's (apps/graph-builder/tools/ontologyViewSpike/lib/graphQueries.js) wherever the rule
// gives the same names, so an answer the spike cached answers it again; the claim page differs on purpose (README).
//
//   graphNamesOf({ viewRule, exportPlan }) → { refusalText } | graphNames
//   makeGraphStatements({ graphNames }) → { statementFor(statementName, ...argumentList) → { cypherText } | { error } }

const path = require('path');
const vocabulary = require(path.join(__dirname, '..', '..', 'vocabulary', 'vocabulary'));

const WRITE_CLAUSE_PATTERN = /\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|CALL|LOAD|FOREACH|DROP)\b/i;
const readOnlyRefusalOf = (cypherText) => (WRITE_CLAUSE_PATTERN.test(cypherText) ? `graph-view REFUSED: a statement carries ${cypherText.match(WRITE_CLAUSE_PATTERN)[0]}; graph-view only reads` : undefined);

// a value placed into Cypher text as a string literal (the read-only HTTP road takes a bare statement, no parameters)
const cypherStringOf = (text) => `'${String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const cypherListOf = (textList) => `[${textList.map(cypherStringOf).join(', ')}]`;
const IDENTIFIER_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

const byLineNumber = (left, right) => left.firstLineNumber - right.firstLineNumber;

const graphNamesOf = ({ viewRule, exportPlan } = {}) => {
	if (!viewRule || !exportPlan) {
		return { refusalText: 'graph-view REFUSED: graphNamesOf needs viewRule and exportPlan' };
	}
	const rowOf = (curie) => viewRule.rowOf(curie);
	const meaningRow = viewRule.rowList.find((oneRow) => oneRow.termKind === 'class' && oneRow.address && oneRow.address.addressKind === 'meaning');
	const inHubRow = viewRule.rowList.find((oneRow) => oneRow.carrier.carrierKind === 'edge' && oneRow.termKind === 'property' && oneRow.rangeIri && viewRule.rowOf(oneRow.rangeIri) && viewRule.rowOf(oneRow.rangeIri).carrier.nameProperty !== undefined && viewRule.rowOf(oneRow.rangeIri).address.addressRule === 'viewTemplate' && oneRow.domainIri === (meaningRow && meaningRow.iri));
	const assertionRow = viewRule.rowList.find((oneRow) => oneRow.termKind === 'class' && oneRow.carrier.carrierKind === 'edge');
	const elementRow = viewRule.rowList.find((oneRow) => oneRow.carrier.carrierKind === 'roleOfSubclass');
	const judgedSubjectRow = viewRule.rowList.find((oneRow) => oneRow.carrier.storedAs === 'elementStableId');
	const relationRow = viewRule.rowList.find((oneRow) => oneRow.carrier.derivation === 'edgeTypeNotation');
	const clueRow = viewRule.rowList.find((oneRow) => oneRow.termKind === 'class' && oneRow.carrier.carrierKind === 'nodeLabel' && oneRow.address && oneRow.address.addressRule === 'viewTemplate' && oneRow.carrier.nameProperty === undefined);
	const absentName = [['the meaning class', meaningRow], ['the meaning-to-hub edge', inHubRow], ['the claim class', assertionRow], ['the element class', elementRow], ['the judged subject', judgedSubjectRow], ['the relation', relationRow], ['the clue class', clueRow]].find((onePair) => onePair[1] === undefined);
	if (absentName !== undefined) {
		return { refusalText: `graph-view REFUSED: the view rule has no row for ${absentName[0]}` };
	}
	const hubRow = viewRule.rowOf(inHubRow.rangeIri);
	const standardVersionPart = elementRow.address.partSourceList.find((onePart) => onePart.nodeLabel !== undefined);
	const standardVersionRow = viewRule.rowList.find((oneRow) => oneRow.termKind === 'class' && oneRow.carrier.nodeLabel === (standardVersionPart && standardVersionPart.nodeLabel));
	if (standardVersionPart === undefined || standardVersionRow === undefined) {
		return { refusalText: 'graph-view REFUSED: the element address names no Label.property part whose label carries a class of the rule' };
	}
	const elementPartPropertyOf = (partName) => (elementRow.address.partSourceList.find((onePart) => onePart.partName === partName && onePart.nodeLabel === undefined) || {}).propertyName;
	const nodePropertyRowListOn = (classIri) => viewRule.rowList.filter((oneRow) => oneRow.carrier.carrierKind === 'nodeProperty' && oneRow.domainIri === classIri).sort(byLineNumber);
	const sampleOrderPropertyName = viewRule.graphPropertyOfTerm(exportPlan.identitySample.orderByTermCurie);
	const selection = exportPlan.namedElementSelection;
	const names = {
		forgedNodeLabel: vocabulary.NODE_LABELS.FORGED_NODE,
		rolePropertyName: viewRule.rolePropertyName,
		meaning: { classIri: meaningRow.iri, nodeLabel: meaningRow.carrier.nodeLabel, iriPropertyName: meaningRow.address.iriPropertyName, nodePropertyRowList: nodePropertyRowListOn(meaningRow.iri), sampleOrderPropertyName },
		inHub: { row: inHubRow, edgeType: inHubRow.carrier.edgeTypeList[0] },
		hub: { classIri: hubRow.iri, nodeLabel: hubRow.carrier.nodeLabel, partNameList: hubRow.address.partNameList, nameProperty: hubRow.carrier.nameProperty },
		standardVersion: { classIri: standardVersionRow.iri, nodeLabel: standardVersionRow.carrier.nodeLabel, partNameList: standardVersionRow.address.partNameList, nameProperty: standardVersionRow.carrier.nameProperty, versionPropertyName: standardVersionPart.propertyName },
		element: { classIri: elementRow.iri, standardNamePropertyName: elementPartPropertyOf('standardName'), elementStableIdPropertyName: elementPartPropertyOf('elementStableId'), literalRowList: viewRule.rowList.filter((oneRow) => oneRow.carrier.carrierKind === 'nodeProperty' && oneRow.carrier.storedAs === 'literal' && (oneRow.domainIri === undefined || viewRule.isSubclassOf(oneRow.domainIri, elementRow.iri))).sort(byLineNumber) },
		elementRoleValueList: viewRule.elementRoleClassRowList.map((oneRow) => oneRow.carrier.roleValue).sort(),
		assertion: { classIri: assertionRow.iri, edgeTypeList: assertionRow.carrier.edgeTypeList, iriPropertyName: assertionRow.address.iriPropertyName },
		judgedSubject: { row: judgedSubjectRow, propertyName: judgedSubjectRow.carrier.propertyName, standardFromPropertyName: judgedSubjectRow.carrier.standardFromPropertyName },
		claimPropertyNameList: [...new Set(viewRule.rowList.filter((oneRow) => oneRow.carrier.carrierKind === 'edgeProperty').map((oneRow) => oneRow.carrier.propertyName).concat([relationRow.carrier.propertyName, judgedSubjectRow.carrier.standardFromPropertyName]))].sort(),
		clue: { classIri: clueRow.iri, nodeLabel: clueRow.carrier.nodeLabel, partNameList: clueRow.address.partNameList, nodePropertyRowList: nodePropertyRowListOn(clueRow.iri) },
		namedElement: {
			roleValueList: selection.roleOfClassCurieList.map((classCurie) => (rowOf(classCurie) || { carrier: {} }).carrier.roleValue),
			edgeTypeTemplateList: selection.objectOfEdgePropertyCurieList.map((propertyCurie) => (rowOf(propertyCurie) || { carrier: { edgeTypeList: [] } }).carrier.edgeTypeList[0]),
		},
		placeholderByName: viewRule.placeholderByName,
	};
	const nameList = [names.forgedNodeLabel, names.rolePropertyName, names.meaning.nodeLabel, names.meaning.iriPropertyName, names.meaning.sampleOrderPropertyName, names.hub.nodeLabel, names.standardVersion.nodeLabel, names.standardVersion.versionPropertyName, names.element.standardNamePropertyName, names.element.elementStableIdPropertyName, names.clue.nodeLabel, names.assertion.iriPropertyName, ...names.hub.partNameList, ...names.standardVersion.partNameList, ...names.clue.partNameList, ...names.claimPropertyNameList, ...names.meaning.nodePropertyRowList.map((oneRow) => oneRow.carrier.propertyName), ...names.element.literalRowList.map((oneRow) => oneRow.carrier.propertyName), ...names.clue.nodePropertyRowList.map((oneRow) => oneRow.carrier.propertyName)];
	const badName = nameList.find((oneName) => typeof oneName !== 'string' || !IDENTIFIER_PATTERN.test(oneName));
	if (badName !== undefined || names.namedElement.roleValueList.some((oneValue) => typeof oneValue !== 'string') || names.namedElement.edgeTypeTemplateList.some((oneValue) => typeof oneValue !== 'string')) {
		return { refusalText: `graph-view REFUSED: a graph name the rule resolves is absent or not a plain identifier (${JSON.stringify(badName)}), or the export plan names a class or property the rule does not carry` };
	}
	return names;
};

const makeGraphStatements = ({ graphNames } = {}) => {
	const names = graphNames;
	const meaning = names.meaning;
	const element = names.element;
	const elementOrderExpression = (variableName) => `${variableName}.${element.standardNamePropertyName} + ' ' + ${variableName}.${element.elementStableIdPropertyName}`;
	const targetColumnList = (variableName) => [...new Set([element.elementStableIdPropertyName, meaning.iriPropertyName])].map((propertyName) => `${variableName}.${propertyName}`).concat([`${variableName}.${element.standardNamePropertyName}`, `${variableName}.${names.rolePropertyName}`]);
	const elementReturnText = (variableName) => [`${variableName}.${element.elementStableIdPropertyName}`, `${variableName}.${element.standardNamePropertyName}`, `${variableName}.${names.rolePropertyName}`].concat(element.literalRowList.map((oneRow) => `${variableName}.${oneRow.carrier.propertyName}`)).join(', ');

	const statementByName = {
		standardVersionList: () => `MATCH (d:${names.standardVersion.nodeLabel}) RETURN ${names.standardVersion.partNameList.map((partName) => `d.${partName}`).join(', ')} ORDER BY d.${names.standardVersion.nameProperty}`,
		hubList: () => `MATCH (h:${names.hub.nodeLabel}) RETURN ${names.hub.partNameList.map((partName) => `h.${partName}`).join(', ')} ORDER BY h.${names.hub.nameProperty}`,
		meaningPage: (afterOrderText, pageRowLimit) => [
			`MATCH (m:${names.forgedNodeLabel}:${meaning.nodeLabel}) WHERE m.${meaning.iriPropertyName} > ${cypherStringOf(afterOrderText)}`,
			`WITH m ORDER BY m.${meaning.iriPropertyName} LIMIT ${pageRowLimit}`,
			`OPTIONAL MATCH (m)-[:${names.inHub.edgeType}]->(h:${names.hub.nodeLabel})`,
			`WITH m, collect([${names.hub.partNameList.map((partName) => `h.${partName}`).join(', ')}]) AS inHubList`,
			`OPTIONAL MATCH (m)-[s]->(t) WHERE type(s) <> ${cypherStringOf(names.inHub.edgeType)}`,
			`RETURN m.${meaning.iriPropertyName} AS meaningStableId, ${meaning.nodePropertyRowList.map((oneRow) => `m.${oneRow.carrier.propertyName}`).concat([`m.${meaning.sampleOrderPropertyName}`]).join(', ')}, inHubList, collect([type(s), ${targetColumnList('t').join(', ')}]) AS outEdgeList`,
			'ORDER BY meaningStableId',
		].join('\n'),
		claimPage: (afterOrderText, pageRowLimit) => [
			`MATCH (s)-[e]->(o) WHERE type(e) IN ${cypherListOf(names.assertion.edgeTypeList)} AND e.${names.assertion.iriPropertyName} > ${cypherStringOf(afterOrderText)}`,
			`WITH s, e, o ORDER BY e.${names.assertion.iriPropertyName} LIMIT ${pageRowLimit}`,
			`OPTIONAL MATCH (j:${names.forgedNodeLabel} {${element.elementStableIdPropertyName}: e.${names.judgedSubject.propertyName}, ${element.standardNamePropertyName}: e.${names.judgedSubject.standardFromPropertyName}})`,
			`RETURN e.${names.assertion.iriPropertyName} AS assertionId, type(e), [${targetColumnList('s').join(', ')}], [${targetColumnList('o').join(', ')}, ${cypherStringOf(meaning.nodeLabel)} IN labels(o)], [${names.claimPropertyNameList.map((propertyName) => `e.${propertyName}`).join(', ')}], [${targetColumnList('j').join(', ')}]`,
			'ORDER BY assertionId',
		].join('\n'),
		namedElementPage: (afterOrderText, pageRowLimit, edgeTypeList) => [
			`MATCH (n:${names.forgedNodeLabel}) WHERE NOT n:${meaning.nodeLabel}`,
			`AND ${elementOrderExpression('n')} > ${cypherStringOf(afterOrderText)}`,
			`AND (${names.namedElement.roleValueList.map((roleValue) => `n.${names.rolePropertyName} = ${cypherStringOf(roleValue)}`).join(' OR ')} OR EXISTS { MATCH (:${meaning.nodeLabel})-[s]->(n) WHERE type(s) IN ${cypherListOf(edgeTypeList)} })`,
			`WITH n, ${elementOrderExpression('n')} AS elementOrderText ORDER BY elementOrderText LIMIT ${pageRowLimit}`,
			`RETURN elementOrderText, ${elementReturnText('n')}`,
			'ORDER BY elementOrderText',
		].join('\n'),
		allElementPage: (afterOrderText, pageRowLimit) => [
			`MATCH (n:${names.forgedNodeLabel}) WHERE n.${names.rolePropertyName} IN ${cypherListOf(names.elementRoleValueList)}`,
			`AND ${elementOrderExpression('n')} > ${cypherStringOf(afterOrderText)}`,
			`WITH n, ${elementOrderExpression('n')} AS elementOrderText ORDER BY elementOrderText LIMIT ${pageRowLimit}`,
			`RETURN elementOrderText, ${elementReturnText('n')}`,
			'ORDER BY elementOrderText',
		].join('\n'),
		graphClueList: (rowLimit) => `MATCH (u:${names.clue.nodeLabel}) RETURN ${names.clue.partNameList.map((partName) => `u.${partName}`).concat(names.clue.nodePropertyRowList.map((oneRow) => `u.${oneRow.carrier.propertyName}`)).join(', ')} ORDER BY u.${names.clue.partNameList[0]} LIMIT ${rowLimit}`,
		identitySampleMemberList: (sampleSize) => `MATCH (m:${meaning.nodeLabel}) WITH m ORDER BY m.${meaning.sampleOrderPropertyName} LIMIT ${sampleSize} RETURN collect(m.${meaning.iriPropertyName})`,
	};

	const statementFor = (statementName, ...argumentList) => {
		if (statementByName[statementName] === undefined) {
			return { error: `graph-view REFUSED: no statement named ${JSON.stringify(statementName)}` };
		}
		const cypherText = statementByName[statementName](...argumentList);
		const refusal = readOnlyRefusalOf(cypherText);
		return refusal ? { error: refusal } : { cypherText };
	};
	return { statementFor };
};

module.exports = { graphNamesOf, makeGraphStatements, cypherStringOf, readOnlyRefusalOf };
