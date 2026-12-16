'use strict';

// A node for each repaired text, beside the CEDS node, whose own text stays as it was published. The
// texts that couldn't be repaired are a list on the layer's root.
//
//     the layer's root ─ DECLARES_REPAIR ─ a repair ─ REPAIRS_TEXT_OF ─ the CEDS node

const { rowsFileName, repairRuleName } = require('../repairRules.json');
const { lostCharacter } = require('./findDamagedTexts');

const longestName = 200;

const makeRepairGraph = ({ damagedTextList, findRepair, layerIdentity, rowsSha256 }) => {
	const makeRepairNode = ({ node, propertyName, valueOrdinal, text, repairedText, columnName, row }) => {
		const { cedsId } = node.propertyByName;
		const { lineNumber, statementKind } = row.cellByColumnName[columnName];
		return {
			stableId: layerIdentity.stableIdFor({ kind: 'repair', naturalName: `${cedsId}/${propertyName}/${valueOrdinal}` }),
			role: 'DmeTextRepair',
			labels: ['CedsTextRepair'],
			propertyByName: {
				name: repairedText.slice(0, longestName),
				description: `Repaired ${propertyName} of CEDS ${cedsId}: the ontology writes '${text}' (U+FFFD replacement characters); the CEDS IDS v14 reference data writes '${repairedText}'. The ontology's text is kept unchanged on the CEDS node; this repair rides beside it.`,
				repairedStableId: node.stableId,
				repairedCedsId: cedsId,
				repairedPropertyName: propertyName,
				repairedValueOrdinal: valueOrdinal,
				faithfulText: text,
				repairedText,
				replacementCharacterCount: text.split(lostCharacter).length - 1,
				repairSourceFileName: rowsFileName,
				repairSourceSha256: rowsSha256,
				repairSourceLineNumber: lineNumber,
				repairSourceStatementKind: statementKind,
				repairSourceTableName: row.tableName,
				repairSourceColumnName: columnName,
				repairSourceCode: row.code,
				repairRuleName,
			},
		};
	};

	const makeRepairEdges = ({ stableId, propertyByName }) => [
		{
			edgeType: 'DECLARES_REPAIR',
			fromStableId: layerIdentity.layerRootStableId,
			toStableId: stableId,
			propertyByName: { provenanceTier: 'structural' },
		},
		{
			edgeType: 'REPAIRS_TEXT_OF',
			fromStableId: stableId,
			toStableId: propertyByName.repairedStableId,
			propertyByName: { provenanceTier: 'spec-authoritative', repairedPropertyName: propertyByName.repairedPropertyName },
		},
	];

	const answerList = damagedTextList.map((damagedText) => ({ ...damagedText, ...findRepair(damagedText) }));
	const nodeList = answerList.filter(({ reason }) => !reason).map(makeRepairNode);
	const unrepairedList = answerList
		.filter(({ reason }) => reason)
		.map(({ node, propertyName, valueOrdinal, reason }) => ({
			stableId: node.stableId,
			cedsId: node.propertyByName.cedsId,
			role: node.role,
			propertyName,
			valueOrdinal,
			reason,
		}));
	const unrepairedCountByReason = Object.fromEntries(
		Object.entries(Object.groupBy(unrepairedList, ({ reason }) => reason)).map(([reason, list]) => [reason, list.length]),
	);

	return {
		nodeList,
		edgeList: nodeList.flatMap(makeRepairEdges),
		rootPropertyByName: {
			repairRuleName,
			damagedTextCount: damagedTextList.length,
			damagedNodeCount: new Set(damagedTextList.map(({ node }) => node.stableId)).size,
			repairedTextCount: nodeList.length,
			unrepairedTextCount: unrepairedList.length,
			unrepairedCountByReasonText: JSON.stringify(unrepairedCountByReason),
			unrepairedTextListText: JSON.stringify(unrepairedList),
		},
		layerReport: { unrepairedCountByReason },
	};
};

module.exports = makeRepairGraph;
