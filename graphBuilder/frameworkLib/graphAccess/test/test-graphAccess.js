'use strict';

// What graphAccess works out by itself, without Docker. devTools/benchTests/tryGraphAccess.js tries the rest.

const assert = require('assert');
const neo4j = require('neo4j-driver');
const { readPublishedPorts, findFreePair } = require('../lib/choosePorts');
const { toGraphValues } = require('../lib/toGraphValues');
const { toNumberList } = require('../lib/loadNodes');
const { writeInBatches } = require('../lib/writeInBatches');

// --------------------------------------------------
// PORTS

const portText = '127.0.0.1:7811->7687/tcp, 127.0.0.1:7812->7474/tcp\n0.0.0.0:7815-7816->7473-7474/tcp, 7687/tcp\n';
const publishedPortSet = readPublishedPorts(portText);
assert.deepStrictEqual([...publishedPortSet], [7811, 7812, 7815, 7816]);
assert.deepStrictEqual(findFreePair({ publishedPortSet, firstPort: 7811, lastPort: 8010 }), { boltPort: 7813, browserPort: 7814 });
assert.deepStrictEqual(findFreePair({ publishedPortSet, firstPort: 7814, lastPort: 8010 }).boltPort, 7817 + 1);
assert.strictEqual(findFreePair({ publishedPortSet, firstPort: 7811, lastPort: 7812 }), undefined);

// --------------------------------------------------
// VALUES

const { graphValueByName } = toGraphValues({ sequence: 3, depth: [1, 2], position: 'iv', weight: 3, nameList: [], isRequired: false });
assert.ok(neo4j.isInt(graphValueByName.sequence));
assert.ok(graphValueByName.depth.every(neo4j.isInt));
assert.strictEqual(graphValueByName.position, 'iv');
assert.strictEqual(graphValueByName.weight, 3);
assert.deepStrictEqual(graphValueByName.nameList, []);
assert.strictEqual(graphValueByName.isRequired, false);

assert.match(toGraphValues({ sequence: 1.5 }).problem, /sequence must be a whole number/);
assert.match(toGraphValues({ name: null }).problem, /name has a null/);
assert.match(toGraphValues({ name: ['a', null] }).problem, /name has a null/);

// --------------------------------------------------
// VECTORS

assert.deepStrictEqual(toNumberList(Buffer.from('0000803f000020c0', 'hex')), [1, -2.5]);

// --------------------------------------------------
// BATCHES: the first answers last, and the rows still come in order

let openCount = 0;
let mostOpen = 0;
const slowGraph = {
	runQuery: ({ parameters: { batch } }, callback) => {
		openCount += 1;
		mostOpen = Math.max(mostOpen, openCount);
		setTimeout(() => {
			openCount -= 1;
			callback(batch[0] === 1500 ? 'the fourth fails' : '', { rowList: [batch[0]] });
		}, batch[0] === 0 ? 40 : 5);
	},
};
const numberList = (length) => Array.from({ length }, (unused, index) => index);
const request = { graphHandle: slowGraph, cypher: '', makeRow: (item) => ({ row: item }), batchesAtOnce: 2 };

writeInBatches({ ...request, itemList: numberList(1200) }, (err, result) => {
	assert.ok(!err, err);
	assert.deepStrictEqual(result.returnedRowList, [0, 500, 1000]);
	assert.strictEqual(mostOpen, 2);

	mostOpen = 0;
	writeInBatches({ ...request, batchesAtOnce: undefined, itemList: numberList(1200) }, () => {
		assert.strictEqual(mostOpen, 1);

		writeInBatches({ ...request, itemList: numberList(2600) }, (failure) => {
			assert.strictEqual(failure, 'the fourth fails');
			console.log('test-graphAccess: right');
		});
	});
});
