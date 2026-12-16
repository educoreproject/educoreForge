'use strict';

const { matchExpected } = require('../lib/matchExpected');
const { checkEqual, finish } = require('../../test/testKit');

const actual = { manifestId: 'm', spend: { spentDollars: 0 }, pairingList: [{ edgeCount: 30, askedCount: 0 }] };
const faultsOf = (expected) => matchExpected({ expected, actual });

checkEqual('part of it', faultsOf({ spend: { spentDollars: 0 }, pairingList: [{ edgeCount: 30 }] }), []);
checkEqual('another value', faultsOf({ pairingList: [{ edgeCount: 29 }] }), [
	'the result.pairingList.0.edgeCount is 30, expected 29',
]);
checkEqual('a value that is missing', faultsOf({ graph: { nodeCount: 1 } }), [
	'the result.graph is missing, expected {"nodeCount":1}',
]);
checkEqual('0 is not missing', faultsOf({ spend: { heldDollars: 0 } }), [
	'the result.spend.heldDollars is missing, expected 0',
]);
checkEqual('a member too many', faultsOf({ pairingList: [] }), ['the result.pairingList has 1 members, expected 0']);
checkEqual('a list is not an object', faultsOf({ spend: [] }), [
	'the result.spend is {"spentDollars":0}, expected []',
]);

finish();
