'use strict';

// Several files may describe the same property of the same shape. Such rows become one:
//
//     { shapeID, propertyID, cellTextByColumnName, sourceFileNameList, conflictList, origin }
//
// They must agree. Where they don't, the profile's knownConflictList says which texts differ and which of
// them to take, and conflictList keeps what each file said. Other texts than those are a fault: the choice was made without them. A column that a file doesn't have says nothing.

const { trimCell, splitLines } = require('./readCells');

const makeMergeRows = ({ sourceProfile, noteFault }) => {
	const { profileColumnList, listConstraintType, knownConflictList } = sourceProfile;
	const leftOutCarriageList = ['notCarried', 'ownerIdentity', 'identityAndTermCurie'];
	const mergedColumnList = profileColumnList.filter(({ carriage }) => !leftOutCarriageList.includes(carriage));

	const groupRows = (profileRowList) => {
		const rowListByAddress = new Map();
		profileRowList.forEach((row) => {
			const address = `${row.cellByHeader.shapeID} ${trimCell(row.cellByHeader.propertyID)}`;
			rowListByAddress.set(address, [...(rowListByAddress.get(address) || []), row]);
		});
		return [...rowListByAddress.values()];
	};

	const readCell = ({ column, row, isList, origin }) => {
		const cellText = row.cellByHeader[column.columnName];
		if (!isList) {
			return trimCell(cellText);
		}
		const lineList = splitLines(cellText);
		if (lineList.includes('')) {
			noteFault(`${origin}: an empty line in the list ${column.columnName}`);
		}
		return lineList.join('\n');
	};

	const mergeGroup = (rowList) => {
		const { shapeID } = rowList[0].cellByHeader;
		const propertyID = trimCell(rowList[0].cellByHeader.propertyID);
		const origin = rowList.map(({ sourceFileName, lineNumber }) => `${sourceFileName} line ${lineNumber}`).join(', ');
		const hasListConstraint = rowList.some(({ cellByHeader }) => cellByHeader.valueConstraintType === listConstraintType);
		const conflictList = [];

		const mergeColumn = (column) => {
			const { columnName, carriage } = column;
			const isList = carriage === 'crossRefLines' || (carriage === 'byConstraintType' && hasListConstraint);
			const saidList = rowList
				.filter(({ cellByHeader }) => cellByHeader[columnName] !== undefined)
				.map((row) => [row.sourceFileName, readCell({ column, row, isList, origin })]);
			const distinctList = [...new Set(saidList.map(([, cellText]) => cellText))];
			if (distinctList.length < 2) {
				return distinctList[0] || '';
			}
			const known = knownConflictList.find(
				(conflict) =>
					conflict.shapeID === shapeID &&
					conflict.propertyID === propertyID &&
					conflict.columnName === columnName &&
					distinctList.length === conflict.cellTextList.length &&
					distinctList.every((cellText) => conflict.cellTextList.includes(cellText)),
			);
			if (!known) {
				noteFault(`${origin}: ${shapeID} ${propertyID} has different texts in ${columnName}: ${distinctList.join(' | ')}`);
				return '';
			}
			const { resolvedCellText } = known;
			conflictList.push({ columnName, cellTextBySourceFileName: Object.fromEntries(saidList), resolvedCellText });
			return resolvedCellText;
		};

		return {
			shapeID,
			propertyID,
			cellTextByColumnName: Object.fromEntries(mergedColumnList.map((column) => [column.columnName, mergeColumn(column)])),
			sourceFileNameList: rowList.map(({ sourceFileName }) => sourceFileName),
			conflictList,
			origin,
		};
	};

	const mergeRows = ({ profileRowList }) => groupRows(profileRowList).map(mergeGroup);

	return { mergeRows };
};

module.exports = makeMergeRows;
