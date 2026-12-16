'use strict';

const { compareStatements } = require('../lib/compareStatements');
const { checkEqual, finish } = require('../../../test/testKit');

const compare = (source, graph) =>
	compareStatements({
		sourceStatementByKey: new Map(Object.entries(source)),
		graphStatementByKey: new Map(Object.entries(graph)),
	});

checkEqual(
	'one of each kind',
	compare(
		{
			same: {},
			sameValue: { valueText: 'a' },
			otherValue: { valueText: 'a', sourceLocation: 'x.csv:4' },
			leftOut: { omittedKind: 'outside' },
			leftOutButThere: { omittedKind: 'outside' },
			missing: {},
		},
		{ same: {}, sameValue: { valueText: 'a' }, otherValue: { valueText: 'b' }, leftOutButThere: {}, extra: {} }
	),
	{
		roundTripClean: false,
		sourceStatementCount: 6,
		graphStatementCount: 5,
		matchedTotal: 3,
		inventedTotal: 1,
		lostTotal: 2,
		explicitlyOmittedTotal: 1,
		explicitlyOmittedByKind: { outside: 1 },
		inventedList: [{ statementKey: 'extra' }],
		lostList: [
			{ statementKey: 'otherValue', sourceValueText: 'a', graphValueText: 'b', sourceLocation: 'x.csv:4' },
			{ statementKey: 'missing' },
		],
	}
);
checkEqual('all the same is clean', compare({ a: {} }, { a: {} }).roundTripClean, true);
checkEqual('something lost is not', compare({ a: {}, b: {} }, { a: {} }).roundTripClean, false);
checkEqual('something invented is not', compare({ a: {} }, { a: {}, b: {} }).roundTripClean, false);
checkEqual('nothing against nothing is not', compare({}, {}).roundTripClean, false);
checkEqual('nor is a source that is all left out', compare({ a: { omittedKind: 'outside' } }, {}).roundTripClean, false);

const many = Object.fromEntries(Array.from({ length: 150 }, (nothing, index) => [`k${index}`, {}]));
const { inventedTotal, inventedList } = compare({ a: {} }, many);
checkEqual('all are counted and a hundred shown', [inventedTotal, inventedList.length], [150, 100]);

finish();
