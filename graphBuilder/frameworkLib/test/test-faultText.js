'use strict';

const { checkEqual, finish } = require('../../test/testKit');
const { compareText } = require('../compareText');
const { faultText } = require('../faultText');

checkEqual('no faults, no text', faultText({ faultList: [], where: 'the source' }), '');
checkEqual('one', faultText({ faultList: ['a'], where: 'the source' }), '1 fault in the source:\n  a');
checkEqual('no place', faultText({ faultList: ['a', 'b'] }), '2 faults:\n  a\n  b');

const manyLineList = faultText({ faultList: Array.from({ length: 12 }, (_, index) => `fault ${index + 1}`) }).split('\n  ');
checkEqual('all are counted', manyLineList[0], '12 faults:');
checkEqual('ten are shown', [manyLineList.length, manyLineList[10]], [11, 'fault 10']);

// a language's rules would put a before B, and é before z
checkEqual('texts in the order of their characters', ['é', 'a', 'z', 'B', 'a'].sort(compareText), ['B', 'a', 'a', 'z', 'é']);

finish();
