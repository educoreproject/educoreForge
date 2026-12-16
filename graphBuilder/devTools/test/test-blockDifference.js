'use strict';

const { checkEqual, checkTrue, finish } = require('../../test/testKit');
const { findDifference } = require('../lib/blockDifference');
const { showDifference } = require('../lib/showDifference');

const nodeLine = (stableId, properties) => ({ kind: 'node', stableId, labels: [], properties });
const edgeLine = (id) => ({ kind: 'edge', type: 'HAS', fromRef: { id: 'a' }, toRef: { id }, properties: {} });
const toBuffer = (lineList) => Buffer.from(lineList.map((line) => `${JSON.stringify(line)}\n`).join(''));

const firstBuffer = toBuffer([{ kind: 'header' }, nodeLine('a', { name: ['x'], size: [1] }), nodeLine('b', {}), edgeLine('b')]);
const secondBuffer = toBuffer([{ kind: 'header' }, nodeLine('a', { name: ['y'], size: [1], more: [2] }), edgeLine('b'), edgeLine('c')]);

const difference = findDifference({ firstBuffer, secondBuffer });
checkEqual('a changed node names its fields', difference.changedList, [
	{
		subject: 'node a',
		fieldList: [
			{ fieldName: 'name', first: ['x'], second: ['y'] },
			{ fieldName: 'more', first: undefined, second: [2] },
		],
	},
]);
checkEqual('only in the first', difference.onlyFirstList, [nodeLine('b', {})]);
checkEqual('only in the second', difference.onlySecondList, [edgeLine('c')]);
checkTrue('the same block', showDifference({ firstBuffer, secondBuffer: firstBuffer, shownCount: 3 }).isSame);

finish();
