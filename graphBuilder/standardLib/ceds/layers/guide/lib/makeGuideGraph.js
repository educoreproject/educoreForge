'use strict';

// The guide's tables as nodes and edges: a node for each concept, and edges to it from the classes and
// the date properties that the guide gives it to.
//
//     the layer's root ─ DECLARES_CONCEPT ─ a concept
//     a class ─ HAS_PRIMARY_CONCEPT, HAS_SECONDARY_CONCEPT ─ a concept
//     a date property ─ HAS_EVENT_DATE_CONCEPT ─ each of its concepts, in the guide's order

const { noConceptText, conceptSeparator } = require('../guideTables.json');

const indexBaseNodes = ({ baseIndex, role }) =>
	Object.fromEntries(baseIndex.nodeListOfRole({ role }).map(({ stableId, propertyByName }) => [propertyByName.cedsId, stableId]));

const makeGuideGraph = ({ rowListByTableName, baseIndex, layerIdentity, guideVersion }) => {
	const faultList = [];
	const conceptStableIdByName = Object.fromEntries(
		rowListByTableName.concept.map(({ conceptName }) => [
			conceptName,
			layerIdentity.stableIdFor({ kind: 'concept', naturalName: conceptName }),
		]),
	);

	// --------------------------------------------------
	// CONCEPTS

	const makeConceptNode = ({ conceptOrdinal, conceptName, conceptDefinition, guidePageNumber, rowOrdinal }) => ({
		stableId: conceptStableIdByName[conceptName],
		role: 'DmeConcept',
		labels: ['CedsConceptualConcept'],
		propertyByName: {
			name: conceptName,
			definition: conceptDefinition,
			description: `${conceptName}: ${conceptDefinition} (CEDS Conceptual Model, CEDS Ontology Guide Version ${guideVersion})`,
			conceptOrdinal: Number(conceptOrdinal),
			guidePageNumber: Number(guidePageNumber),
			guideRowOrdinal: rowOrdinal,
			guideVersion,
		},
	});

	const makeRootEdge = ({ conceptName }) => ({
		edgeType: 'DECLARES_CONCEPT',
		fromStableId: layerIdentity.layerRootStableId,
		toStableId: conceptStableIdByName[conceptName],
		propertyByName: { provenanceTier: 'structural' },
	});

	// --------------------------------------------------
	// WHAT HAS THEM

	const makeConceptEdge = ({ edgeType, fromStableIdByCedsId, cedsId, conceptName, row, propertyByName }) => {
		const fromStableId = fromStableIdByCedsId[cedsId];
		const toStableId = conceptStableIdByName[conceptName];
		const { rowOrdinal, guidePageNumber } = row;
		if (!fromStableId) {
			faultList.push(`${edgeType}, row ${rowOrdinal}: CEDS has no ${cedsId} of that kind`);
		}
		if (!toStableId) {
			faultList.push(`${edgeType}, row ${rowOrdinal}: ${conceptName} isn't one of the guide's concepts`);
		}
		return {
			edgeType,
			fromStableId,
			toStableId,
			propertyByName: {
				provenanceTier: 'spec-authoritative',
				...propertyByName,
				guideRowOrdinal: rowOrdinal,
				guidePageNumber: Number(guidePageNumber),
				guideVersion,
			},
		};
	};

	const classStableIdByCedsId = indexBaseNodes({ baseIndex, role: 'DmeClass' });
	const makeClassEdges = (row) =>
		[
			['HAS_PRIMARY_CONCEPT', row.primaryConcept],
			['HAS_SECONDARY_CONCEPT', row.secondaryConcept],
		]
			.filter(([edgeType, conceptName]) => edgeType === 'HAS_PRIMARY_CONCEPT' || conceptName !== noConceptText)
			.map(([edgeType, conceptName]) =>
				makeConceptEdge({
					edgeType,
					fromStableIdByCedsId: classStableIdByCedsId,
					cedsId: row.classId,
					conceptName,
					row,
					propertyByName: { guideClassName: row.className },
				}),
			);

	const propertyStableIdByCedsId = indexBaseNodes({ baseIndex, role: 'DmeProperty' });
	const makeDateEdges = (row) =>
		row.conceptText.split(conceptSeparator).map((conceptName, index) =>
			makeConceptEdge({
				edgeType: 'HAS_EVENT_DATE_CONCEPT',
				fromStableIdByCedsId: propertyStableIdByCedsId,
				cedsId: row.propertyId,
				conceptName,
				row,
				propertyByName: { conceptOrdinal: index + 1, guidePropertyName: row.propertyName, guideClassText: row.classText },
			}),
		);

	// --------------------------------------------------

	const nodeList = rowListByTableName.concept.map(makeConceptNode);
	const edgeList = [
		...rowListByTableName.concept.map(makeRootEdge),
		...rowListByTableName.class.flatMap(makeClassEdges),
		...rowListByTableName.dateProperty.flatMap(makeDateEdges),
	];
	return { nodeList, edgeList, faultList };
};

module.exports = makeGuideGraph;
