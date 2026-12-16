'use strict';

// Joins the two tables that describe the same terms: one defines them, the other gives their IRIs.
// The rows belong together by place, so both tables must name the same terms in the same order.
// A standard that gives no IRIs has no term table, and its rows come back without a termRow.

const nameOf = ({ cellByColumnName }) => cellByColumnName.alias;

const pairRows = ({ definitionTable, termTable }) => {
	if (!termTable) {
		return { pairList: definitionTable.rowList.map((definitionRow) => ({ definitionRow })), faultList: [] };
	}
	const definedNameList = definitionTable.rowList.map(nameOf);
	const termNameList = termTable.rowList.map(nameOf);
	const unlike = Array.from({ length: Math.max(definedNameList.length, termNameList.length) }, (unused, index) => index).find(
		(index) => definedNameList[index] !== termNameList[index],
	);
	if (unlike !== undefined) {
		const where = `Tables ${definitionTable.tableNumber} and ${termTable.tableNumber}, row ${unlike + 1}`;
		return {
			pairList: [],
			faultList: [`${where}: ${definedNameList[unlike] || 'no row'} in one, ${termNameList[unlike] || 'no row'} in the other`],
		};
	}
	return {
		pairList: definitionTable.rowList.map((definitionRow, index) => ({ definitionRow, termRow: termTable.rowList[index] })),
		faultList: [],
	};
};

module.exports = pairRows;
