'use strict';

// What the IDS rows say about each damaged text of the CEDS nodes:
//
//     repaired|<node>|<property>|<which value>|text|<the repaired text>
//     repaired|<node>|<property>|<which value>|damagedText|<the text as CEDS has it>
//     repaired|<node>|<property>|<which value>|from|<file>:<table>:<column>:<line>:<insert or update>:<code>
//     unrepaired|<node>|<property>|<which value>|<reason>
//
// The decision is made here by its own code and not the forge's, so a mistake in either shows. Nodes are all it has, no edges:
// a value and the properties that use it name the same option set.

const { rowsFileName, columnNameByPropertyName, reasonByCase } = require('../repairRules.json');
const { findDamagedTexts, listValues, lostCharacter } = require('./findDamagedTexts');

// the same text but for the lost characters, each of which is one character here
const isRepairOf = ({ damagedText, text }) => {
	const damagedCharacterList = [...damagedText];
	const characterList = [...text];
	return (
		damagedCharacterList.length === characterList.length &&
		damagedCharacterList.every((character, index) =>
			character === lostCharacter ? characterList[index] !== lostCharacter : character === characterList[index]
		)
	);
};

const makeReadSourceStatements =
	({ collectStatements }) =>
	({ baseNodeList, rowList, propertyCedsIdListByTableName }) => {
		const statements = collectStatements();

		const propertyListByOptionSet = Object.groupBy(
			baseNodeList.filter(({ role }) => role === 'DmeProperty'),
			({ propertyByName }) => propertyByName.rangeOptionSetId
		);
		const rowListByCode = Object.groupBy(rowList, ({ code }) => code);

		const findRows = ({ propertyByName: { rangeOptionSetId, notation = [] } }) => {
			const usedByIdList = (propertyListByOptionSet[rangeOptionSetId] || []).map(({ propertyByName }) => propertyByName.cedsId);
			const isForValue = ({ tableName }) =>
				(propertyCedsIdListByTableName[tableName] || []).some((cedsId) => usedByIdList.includes(cedsId));
			return listValues(notation).flatMap((code) => (rowListByCode[code.trim()] || []).filter(isForValue));
		};

		// { reason } or { cell, row, columnName }
		const decide = ({ node, propertyName, text }) => {
			const columnName = columnNameByPropertyName[propertyName];
			if (node.role !== 'DmeOptionValue') {
				return { reason: reasonByCase.notAnOptionValue };
			}
			if (!columnName) {
				return { reason: reasonByCase.noColumn };
			}
			const foundList = findRows(node)
				.map((row) => ({ row, columnName, cell: row.cellByColumnName[columnName] }))
				.filter(({ cell }) => typeof cell?.value === 'string');
			const repairList = foundList.filter(({ cell }) => isRepairOf({ damagedText: text, text: cell.value }));
			const textCount = new Set(repairList.map(({ cell }) => cell.value)).size;
			if (textCount !== 1) {
				const missingCase = foundList.length === 0 ? 'noRow' : 'otherText';
				return { reason: reasonByCase[textCount === 0 ? missingCase : 'severalTexts'] };
			}
			// the first by table and line
			return repairList.reduce((first, other) => {
				const isBefore =
					other.row.tableName === first.row.tableName
						? other.cell.lineNumber < first.cell.lineNumber
						: other.row.tableName < first.row.tableName;
				return isBefore ? other : first;
			});
		};

		const nodeByStableId = new Map(baseNodeList.map((node) => [node.stableId, node]));
		findDamagedTexts({ baseIndex: { nodeByStableId } }).forEach(({ node, propertyName, valueOrdinal, text }) => {
			const place = [node.stableId, propertyName, valueOrdinal];
			const { reason, cell, row, columnName } = decide({ node, propertyName, text });
			if (reason) {
				statements.addKey(['unrepaired', ...place, reason]);
				return;
			}
			const from = [rowsFileName, row.tableName, columnName, cell.lineNumber, cell.statementKind, row.code].join(':');
			const sourceLocation = `${rowsFileName} line ${cell.lineNumber}`;
			statements.addKey(['repaired', ...place, 'text', cell.value], { sourceLocation });
			statements.addKey(['repaired', ...place, 'damagedText', text]);
			statements.addKey(['repaired', ...place, 'from', from], { sourceLocation });
		});
		return statements;
	};

module.exports = makeReadSourceStatements;
