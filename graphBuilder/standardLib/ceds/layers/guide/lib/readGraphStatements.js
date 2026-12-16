'use strict';

// What the layer says, as cells of the guide's tables. A row about a class or a property is one edge or more, and each edge
// carries the row's other cells. Where two edges of a row differ, both texts are statements, and the source has only one.

const { layerVersion } = require('../layerFacts.json');
const { noConceptText, conceptSeparator } = require('../guideTables.json');
const sortLayer = require('../../lib/sortLayer');

const classColumnByEdgeType = { HAS_PRIMARY_CONCEPT: 'primaryConcept', HAS_SECONDARY_CONCEPT: 'secondaryConcept' };
const dateEdgeType = 'HAS_EVENT_DATE_CONCEPT';
const rowTier = 'spec-authoritative';

const makeReadGraphStatements =
	({ collectStatements }) =>
	(graph) => {
		const statements = collectStatements();
		const { itemNodeList, linkEdgeList, findNode } = sortLayer({
			graph,
			itemRole: 'DmeConcept',
			declaringEdgeType: 'DECLARES_CONCEPT',
			statements,
		});

		const addRow = ({ tableName, rowId, cellByColumnName }) =>
			Object.entries(cellByColumnName).forEach(([columnName, cellText]) =>
				statements.addOnce(['cell', tableName, rowId, columnName, cellText])
			);
		const nameOf = (stableId) => findNode(stableId).propertyByName.name;
		// the guide's version and the layer's are the same on every node and edge
		const versionNameList = ({ guideVersion }) => (guideVersion === layerVersion ? ['guideVersion'] : []);

		const readConcept = ({ stableId, propertyByName }) => {
			const { name, definition, conceptOrdinal, guidePageNumber, guideRowOrdinal } = propertyByName;
			addRow({
				tableName: 'concept',
				rowId: name,
				cellByColumnName: {
					conceptOrdinal,
					conceptName: name,
					conceptDefinition: definition,
					guidePageNumber,
					rowOrdinal: guideRowOrdinal,
				},
			});
			statements.addUnreadOfNode({
				node: { stableId, propertyByName },
				stableUriPropertyName: 'uri',
				readNameList: [
					...['name', 'definition', 'description', 'conceptOrdinal', 'guidePageNumber', 'guideRowOrdinal'],
					...['layerKey', 'layerVersion', ...versionNameList(propertyByName)],
				],
			});
		};

		const addUnreadOfRow = ({ edge, readNameList }) =>
			statements.addUnreadOfEdge({
				edge,
				provenanceTier: rowTier,
				readNameList: [...readNameList, 'guidePageNumber', 'guideRowOrdinal', ...versionNameList(edge.propertyByName)],
			});

		const readClass = (classEdgeList) => {
			const classId = findNode(classEdgeList[0].fromStableId).propertyByName.cedsId;
			const hasSecondary = classEdgeList.some(({ edgeType }) => classColumnByEdgeType[edgeType] === 'secondaryConcept');
			classEdgeList.forEach((edge) => {
				const { guideClassName, guidePageNumber, guideRowOrdinal } = edge.propertyByName;
				addRow({
					tableName: 'class',
					rowId: classId,
					cellByColumnName: {
						className: guideClassName,
						classId,
						...(!hasSecondary && { secondaryConcept: noConceptText }),
						[classColumnByEdgeType[edge.edgeType]]: nameOf(edge.toStableId),
						guidePageNumber,
						rowOrdinal: guideRowOrdinal,
					},
				});
				addUnreadOfRow({ edge, readNameList: ['guideClassName'] });
			});
		};

		const readDateProperty = (dateEdgeList) => {
			const propertyId = findNode(dateEdgeList[0].fromStableId).propertyByName.cedsId;
			const orderedEdgeList = dateEdgeList.toSorted(
				(one, other) => one.propertyByName.conceptOrdinal - other.propertyByName.conceptOrdinal
			);
			const conceptText = orderedEdgeList.map(({ toStableId }) => nameOf(toStableId)).join(conceptSeparator);
			orderedEdgeList.forEach((edge, index) => {
				const { guidePropertyName, guideClassText, conceptOrdinal, guidePageNumber, guideRowOrdinal } = edge.propertyByName;
				addRow({
					tableName: 'dateProperty',
					rowId: propertyId,
					cellByColumnName: {
						propertyName: guidePropertyName,
						propertyId,
						classText: guideClassText,
						conceptText,
						guidePageNumber,
						rowOrdinal: guideRowOrdinal,
					},
				});
				addUnreadOfRow({
					edge,
					readNameList: ['guidePropertyName', 'guideClassText', ...(conceptOrdinal === index + 1 ? ['conceptOrdinal'] : [])],
				});
			});
		};

		const groupByFrom = (edgeList) => Object.values(Object.groupBy(edgeList, ({ fromStableId }) => fromStableId));
		const isClassEdge = ({ edgeType }) => Object.hasOwn(classColumnByEdgeType, edgeType);
		const isDateEdge = ({ edgeType }) => edgeType === dateEdgeType;

		itemNodeList.forEach(readConcept);
		groupByFrom(linkEdgeList.filter(isClassEdge)).forEach(readClass);
		groupByFrom(linkEdgeList.filter(isDateEdge)).forEach(readDateProperty);
		linkEdgeList
			.filter((edge) => !isClassEdge(edge) && !isDateEdge(edge))
			.forEach(({ edgeType, fromStableId, toStableId }) => statements.addUnread(edgeType, fromStableId, toStableId));
		return statements;
	};

module.exports = makeReadGraphStatements;
