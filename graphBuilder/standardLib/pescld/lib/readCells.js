'use strict';

// Turns cells into values. The profile names each column's carriage: text, boolean, or one that the
// walk handles itself. Spaces around a cell, or around a line of a list, aren't part of its value.

const trimCell = (cellText = '') => cellText.trim();

const splitLines = (cellText) => (cellText === '' ? [] : cellText.split('\n').map((lineText) => lineText.trim()));

const makeReadCells = ({ sourceProfile, namespaceIriByPrefix, noteFault }) => {
	const { curiePattern, booleanByCellText } = sourceProfile;
	const curieExpression = new RegExp(curiePattern);

	const isCurie = (cellText) => curieExpression.test(cellText);

	// abc:name as { termCurie, termIri }
	const expandCurie = ({ curieText, origin }) => {
		const [, prefix, localName] = curieText.match(curieExpression) || [];
		const namespaceIri = namespaceIriByPrefix[prefix];
		if (!namespaceIri) {
			noteFault(prefix ? `${origin}: the prefix of ${curieText} isn't declared` : `${origin}: ${curieText} isn't a prefix and a name`);
			return {};
		}
		return { termCurie: curieText, termIri: `${namespaceIri}${localName}` };
	};

	const readValue = ({ column, cellText, origin }) => {
		if (column.carriage === 'text') {
			return cellText;
		}
		if (!(cellText in booleanByCellText)) {
			noteFault(`${origin}: ${column.columnName} is ${cellText}, not one of ${Object.keys(booleanByCellText).join(', ')}`);
		}
		return booleanByCellText[cellText];
	};

	// an empty cell gives no property
	const carryColumns = ({ columnList, cellTextByColumnName, origin }) =>
		Object.fromEntries(
			columnList
				.filter(({ carriage, columnName }) => ['text', 'boolean'].includes(carriage) && cellTextByColumnName[columnName])
				.flatMap((column) => {
					const value = readValue({ column, cellText: cellTextByColumnName[column.columnName], origin });
					return [column.propertyName, column.dmeTextPropertyName]
						.filter((propertyName) => propertyName)
						.map((propertyName) => [propertyName, value]);
				}),
		);

	return { isCurie, expandCurie, carryColumns };
};

module.exports = { trimCell, splitLines, makeReadCells };
