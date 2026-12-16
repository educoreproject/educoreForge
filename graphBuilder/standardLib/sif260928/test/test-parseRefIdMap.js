'use strict';

const { parseRefIdMap } = require('../lib/parseRefIdMap');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const parse = (lineList) =>
	parseRefIdMap({
		text: ['refIdProperty\tinferredTarget\tresolvedTable', ...lineList, ''].join('\n'),
		sourceFileName: 'typed.tsv',
	});

checkEqual('a name that is there twice', parse(['BoxRefId\tBoxs\tParcels', 'BoxRefId\tBoxs\tParcels', 'PayerRefId\t\tPersons']), {
	fault: '',
	tableTitleByRefIdName: { BoxRefId: 'Parcels', PayerRefId: 'Persons' },
});
checkIncludes(
	'a name with two tables',
	parse(['BoxRefId\tBoxs\tParcels', 'BoxRefId\tBoxs\tStamps']).fault,
	'typed.tsv: BoxRefId refers to Parcels and to Stamps',
);
checkIncludes('a name without a table', parse(['BoxRefId\tBoxs\t']).fault, 'no resolvedTable in: BoxRefId');

finish();
