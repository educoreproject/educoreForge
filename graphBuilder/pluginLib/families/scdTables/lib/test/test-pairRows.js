'use strict';

const pairRows = require('../pairRows');
const { checkEqual, finish } = require('../../../../../test/testKit');

const makeTable = (tableNumber, nameList) => ({
	tableNumber,
	rowList: nameList.map((alias) => ({ tableNumber, cellByColumnName: { alias } })),
});
const pair = (definedNameList, termNameList) => {
	const { pairList, faultList } = pairRows({
		definitionTable: makeTable(1, definedNameList),
		termTable: termNameList && makeTable(12, termNameList),
	});
	return [pairList.map(({ definitionRow, termRow }) => [definitionRow.cellByColumnName.alias, termRow && termRow.tableNumber]), faultList];
};

checkEqual('two tables', pair(['a', 'b'], ['a', 'b']), [[['a', 12], ['b', 12]], []]);
checkEqual('no term table', pair(['a']), [[['a', undefined]], []]);
checkEqual('another order', pair(['a', 'b'], ['b', 'a']), [[], ['Tables 1 and 12, row 1: a in one, b in the other']]);
checkEqual('a term too many', pair(['a'], ['a', 'b']), [[], ['Tables 1 and 12, row 2: no row in one, b in the other']]);
checkEqual('a term too few', pair(['a', 'b'], ['a']), [[], ['Tables 1 and 12, row 2: b in one, no row in the other']]);

finish();
