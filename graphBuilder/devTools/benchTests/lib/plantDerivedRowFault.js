'use strict';

// Faults planted in rows that were worked out, to see that checkDerivedRows finds each kind.

const changeFirst = ({ rowList, change }) => (rowList.length ? [change(rowList[0]), ...rowList.slice(1)] : rowList);

const faultMakerByName = {
	// One letter of the first definition text changed.
	definitionLetter: ({ rowListByName }) => {
		const rowIndex = rowListByName.elementRowList.findIndex(({ definitionText }) => definitionText);
		const elementRowList = rowListByName.elementRowList.map((row, index) =>
			index === rowIndex ? { ...row, definitionText: `${row.definitionText.slice(0, -1)}#` } : row,
		);
		return { ...rowListByName, elementRowList };
	},
	// The last row of the longest list left out.
	missingRow: ({ rowListByName }) => {
		const longestName = Object.keys(rowListByName).sort((left, right) => rowListByName[right].length - rowListByName[left].length)[0];
		return { ...rowListByName, [longestName]: rowListByName[longestName].slice(0, -1) };
	},
	// The values of the second and third columns of the first row of each list put in each other's place.
	swappedColumns: ({ rowListByName }) =>
		Object.keys(rowListByName).reduce((soFar, listName) => {
			const swap = (row) => {
				const [, second, third] = Object.keys(row);
				return { ...row, [second]: row[third], [third]: row[second] };
			};
			return { ...soFar, [listName]: changeFirst({ rowList: rowListByName[listName], change: swap }) };
		}, {}),
	// Handled where the "has been indexed" line is compared.
	missingIndexedLine: ({ rowListByName }) => rowListByName,
	// Handled where the cited decision blocks are compared.
	forgottenCitation: ({ rowListByName }) => rowListByName,
};

const plantFault = ({ plantedFaultName, rowListByName }) => {
	const makeFault = faultMakerByName[plantedFaultName];
	if (!makeFault) {
		throw new Error(`plantFault: no fault is named ${plantedFaultName} (${Object.keys(faultMakerByName).join(', ')})`);
	}
	return makeFault({ rowListByName });
};

module.exports = { plantFault };
