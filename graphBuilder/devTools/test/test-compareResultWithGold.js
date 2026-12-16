'use strict';

const { compareResultWithGold } = require('../lib/compareResultWithGold');
const { checkEqual, checkIncludes, finish } = require('../../test/testKit');

const goldBlockList = [
	{ schemaBlockRefId: 'A1', blockType: 'standardBase', standardKey: 'a', nodeCount: 5, edgeCount: 4 },
	{ schemaBlockRefId: 'L1', blockType: 'layer', standardKey: 'a', layerKey: 'extra', nodeCount: 2, edgeCount: 1 },
	{ schemaBlockRefId: 'B1', blockType: 'standardBase', standardKey: 'b', nodeCount: 7, edgeCount: 6 },
	{ schemaBlockRefId: 'R1', blockType: 'relationship', source: 'a', target: 'b', pairingName: 'aToB', nodeCount: 4, edgeCount: 2 },
];
const recipe = { standardList: ['a'], bridgeList: [{ source: 'a', target: 'b' }] };

const base = { standardKey: 'a', schemaBlockRefId: 'A1', alreadySaved: true, nodeCount: 5, edgeCount: 4 };
const layer = { standardKey: 'a', layerKey: 'extra', schemaBlockRefId: 'L1', alreadySaved: true };
const pairing = {
	source: 'a', target: 'b', pairingName: 'aToB', schemaBlockRefId: 'R1',
	alreadySaved: true, keptOlderBlock: true, edgeCount: 2, askedCount: 0,
};
const emptyPairing = { ...pairing, pairingName: 'none', schemaBlockRefId: null, edgeCount: 0 };
const rightResult = { standardList: [base], layerList: [layer], pairingList: [pairing, emptyPairing] };

const faultsOf = (change, otherIdPlaceList = []) => {
	const { comparedList, extraPlaceList } = compareResultWithGold({
		result: { ...rightResult, ...change },
		recipe,
		goldBlockList,
		otherIdPlaceList,
	});
	return [
		...comparedList.flatMap(({ place, faultList }) => faultList.map((fault) => `${place}: ${fault}`)),
		...extraPlaceList.map((place) => `${place}: extra`),
	];
};

checkEqual('the right result', faultsOf({}), []);
checkEqual('b was only read, and nobody asked for it', faultsOf({}).length, 0);

// --------------------------------------------------
// MISSING, OR ONLY READ

checkEqual('a missing layer', faultsOf({ layerList: [] }), [
	'layer a, extra: the run does not say that it made or kept it',
]);
checkEqual(
	'a base that is only in the manifest',
	faultsOf({ standardList: [], addedList: ['A1'], memberList: [{ schemaBlockRefId: 'A1' }] }),
	['base a: the run does not say that it made or kept it'],
);
checkEqual(
	'a base named without a word of its making',
	faultsOf({ standardList: [{ standardKey: 'a', schemaBlockRefId: 'A1' }] }),
	[
		'base a: the run does not say whether it was saved already',
		"base a: nodeCount is undefined, and the gold's is 5",
		"base a: edgeCount is undefined, and the gold's is 4",
	],
);

// --------------------------------------------------
// MADE, BUT DIFFERENT

checkEqual('another ID', faultsOf({ layerList: [{ ...layer, schemaBlockRefId: 'L2' }] }), [
	"layer a, extra: its ID is L2, and the gold's is L1",
]);
checkEqual('another ID that is known', faultsOf({ layerList: [{ ...layer, schemaBlockRefId: 'L2' }] }, ['layer a, extra']), []);
checkEqual('a known place must still be made', faultsOf({ layerList: [] }, ['layer a, extra']).length, 1);
checkEqual(
	'and have the right counts',
	faultsOf({ standardList: [{ ...base, schemaBlockRefId: 'A2', nodeCount: 6 }] }, ['base a']),
	["base a: nodeCount is 6, and the gold's is 5"],
);
checkIncludes('a link too many', faultsOf({ pairingList: [{ ...pairing, edgeCount: 3 }] }).join(), 'edgeCount is 3');
checkIncludes('a question asked', faultsOf({ pairingList: [{ ...pairing, askedCount: 1 }] }).join(), '1 questions had no');
checkEqual('a pairing the gold lacks', faultsOf({ pairingList: [pairing, { ...pairing, pairingName: 'more' }] }), [
	'bridge a to b, more: extra',
]);

finish();
