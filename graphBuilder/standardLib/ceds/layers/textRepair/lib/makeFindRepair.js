'use strict';

// Finds what a damaged text of an option value said, in the IDS reference table of the same value:
//
//     the value ─ its option set ─ the properties that use the set ─ the tables for them ─ the row with the value's code
//
// The row's text is the repair only when it differs from the damaged one in nothing but the lost
// characters, one for each, and when no other row for that value has another such text.

const { columnNameByPropertyName, reasonByCase } = require('../repairRules.json');
const { listValues, lostCharacter } = require('./findDamagedTexts');

const addressOf = ({ propertyCedsId, code }) => `${propertyCedsId} ${code}`;

const escapeText = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const makePattern = (damagedText) =>
	new RegExp(`^${damagedText.split(lostCharacter).map(escapeText).join(`[^${lostCharacter}]`)}$`, 'su');

const makeFindRepair = ({ baseIndex, rowList, propertyCedsIdListByTableName }) => {
	// --------------------------------------------------
	// THE WAY FROM A VALUE TO ITS ROWS

	const rowListByAddress = new Map();
	rowList.forEach((row) =>
		(propertyCedsIdListByTableName[row.tableName] || []).forEach((propertyCedsId) => {
			const address = addressOf({ propertyCedsId, code: row.code });
			rowListByAddress.set(address, [...(rowListByAddress.get(address) || []), row]);
		}),
	);

	// { <to>: [<from>, …] } for all the edges of one type that leave nodes of one role
	const indexBackwards = ({ role, edgeType }) =>
		Object.groupBy(
			baseIndex
				.nodeListOfRole({ role })
				.flatMap((node) =>
					baseIndex.targetStableIdListOf({ edgeType, fromStableId: node.stableId }).map((toStableId) => ({ node, toStableId })),
				),
			({ toStableId }) => toStableId,
		);
	const optionSetListByValue = indexBackwards({ role: 'DmeOptionSet', edgeType: 'HAS_VALUE' });
	const propertyListByOptionSet = indexBackwards({ role: 'DmeProperty', edgeType: 'HAS_OPTION_SET' });

	const findRows = ({ stableId, propertyByName }) => {
		const propertyCedsIdList = (optionSetListByValue[stableId] || [])
			.flatMap(({ node }) => propertyListByOptionSet[node.stableId] || [])
			.map(({ node }) => node.propertyByName.cedsId);
		const codeList = listValues(propertyByName.notation ?? []).map((notation) => notation.trim());
		return propertyCedsIdList.flatMap((propertyCedsId) =>
			codeList.flatMap((code) => rowListByAddress.get(addressOf({ propertyCedsId, code })) || []),
		);
	};

	// --------------------------------------------------
	// findRepair({ node, propertyName, text }) -> { repairedText, columnName, row }, or { reason } why not

	const findRepair = ({ node, propertyName, text }) => {
		if (node.role !== 'DmeOptionValue') {
			return { reason: reasonByCase.notAnOptionValue };
		}
		const columnName = columnNameByPropertyName[propertyName];
		if (!columnName) {
			return { reason: reasonByCase.noColumn };
		}
		const cellOf = (row) => row.cellByColumnName[columnName];
		const candidateList = findRows(node).filter((row) => typeof cellOf(row)?.value === 'string');
		if (candidateList.length === 0) {
			return { reason: reasonByCase.noRow };
		}
		const pattern = makePattern(text);
		const fittingList = candidateList.filter((row) => pattern.test(cellOf(row).value));
		const textCount = new Set(fittingList.map((row) => cellOf(row).value)).size;
		if (textCount !== 1) {
			return { reason: textCount === 0 ? reasonByCase.otherText : reasonByCase.severalTexts };
		}
		const compareRows = (one, other) =>
			one.tableName === other.tableName ? cellOf(one).lineNumber - cellOf(other).lineNumber : one.tableName < other.tableName ? -1 : 1;
		const [row] = fittingList.sort(compareRows);
		return { repairedText: cellOf(row).value, columnName, row };
	};

	return { findRepair };
};

module.exports = makeFindRepair;
