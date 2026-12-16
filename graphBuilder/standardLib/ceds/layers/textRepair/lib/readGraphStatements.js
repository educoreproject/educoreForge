'use strict';

// What the layer says, as statements of the kind that the source gives: one node for each repair, and on the layer's root the
// list of the texts that have none

const { repairRuleName } = require('../repairRules.json');
const { lostCharacter } = require('./findDamagedTexts');
const sortLayer = require('../../lib/sortLayer');

const repairEdgeType = 'REPAIRS_TEXT_OF';
const repairTier = 'spec-authoritative';

const readNameList = [
	...['name', 'description', 'layerKey', 'layerVersion', 'faithfulText', 'repairedText', 'repairSourceSha256'],
	...['repairedPropertyName', 'repairedValueOrdinal', 'repairSourceFileName', 'repairSourceTableName'],
	...['repairSourceColumnName', 'repairSourceLineNumber', 'repairSourceStatementKind', 'repairSourceCode'],
];

const makeReadGraphStatements =
	({ collectStatements }) =>
	(graph) => {
		const statements = collectStatements();
		const { rootNode, itemNodeList, linkEdgeList, findNode } = sortLayer({
			graph,
			itemRole: 'DmeTextRepair',
			declaringEdgeType: 'DECLARES_REPAIR',
			statements,
		});
		if (statements.faultList.length > 0) {
			return statements;
		}
		const repairEdgeListByFrom = Object.groupBy(linkEdgeList, ({ fromStableId }) => fromStableId);

		const readRepair = (node) => {
			const { stableId, propertyByName } = node;
			const [edge, secondEdge] = repairEdgeListByFrom[stableId] || [];
			if (!edge || secondEdge || edge.edgeType !== repairEdgeType) {
				statements.addUnread(stableId, 'not the repair of one node');
				return;
			}
			const { repairedPropertyName, repairedValueOrdinal, repairedText, faithfulText } = propertyByName;
			const place = [edge.toStableId, repairedPropertyName, repairedValueOrdinal];
			const from = ['FileName', 'TableName', 'ColumnName', 'LineNumber', 'StatementKind', 'Code']
				.map((part) => propertyByName[`repairSource${part}`])
				.join(':');
			statements.addKey(['repaired', ...place, 'text', repairedText]);
			statements.addKey(['repaired', ...place, 'damagedText', faithfulText]);
			statements.addKey(['repaired', ...place, 'from', from]);

			// what repeats something else is worth a statement only where it says otherwise
			const repeatedByName = {
				repairedStableId: edge.toStableId,
				repairedCedsId: findNode(edge.toStableId).propertyByName.cedsId,
				replacementCharacterCount: faithfulText.split(lostCharacter).length - 1,
				repairRuleName,
			};
			const repeatedNameList = Object.keys(repeatedByName).filter((name) => propertyByName[name] === repeatedByName[name]);
			statements.addUnreadOfNode({ node, stableUriPropertyName: 'uri', readNameList: [...readNameList, ...repeatedNameList] });
			statements.addUnreadOfEdge({
				edge,
				provenanceTier: repairTier,
				readNameList: edge.propertyByName.repairedPropertyName === repairedPropertyName ? ['repairedPropertyName'] : [],
			});
		};

		const itemStableIdSet = new Set(itemNodeList.map(({ stableId }) => stableId));
		itemNodeList.forEach(readRepair);
		linkEdgeList
			.filter(({ fromStableId }) => !itemStableIdSet.has(fromStableId))
			.forEach(({ edgeType, fromStableId, toStableId }) => statements.addUnread(edgeType, fromStableId, toStableId));
		JSON.parse(rootNode.propertyByName.unrepairedTextListText).forEach(({ stableId, propertyName, valueOrdinal, reason }) =>
			statements.addKey(['unrepaired', stableId, propertyName, valueOrdinal, reason])
		);
		return statements;
	};

module.exports = makeReadGraphStatements;
