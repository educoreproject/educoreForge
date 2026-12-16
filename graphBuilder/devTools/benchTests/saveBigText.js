'use strict';

// Saves a block of 530,000,000 bytes in a new database, opens it and compares the bytes. Then tries
// one byte over the limit, which must be refused by name. Run it alone: it needs a few GB of memory.
//
//     node devTools/benchTests/saveBigText.js

const Database = require('better-sqlite3');
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../test/testKit');
const { makeTestStores } = require('../../frameworkLib/stores/test/makeTestStores');
const { makeBaseBlock } = require('../../frameworkLib/validators/test/madeUpThings');
const { largestByteCount } = require('../../frameworkLib/stores/lib/bigText');

console.log('saving and opening a text of 530,000,000 bytes');

const wantedByteCount = 530000000;
const makeBigBlock = (lastLength) =>
	makeBaseBlock({
		standardKey: 'big',
		extraNodeList: [100000000, 100000000, 50000000, lastLength].map((length, index) => ({
			localName: `z${index}`,
			role: 'DmeClass',
			propertyByName: { name: 'é'.repeat(length) },
		})),
	});
const bigBlock = makeBigBlock(14990000);
const bigBuffer = bigBlock.blockBuffer;
checkTrue('the size is as said', Math.abs(bigBuffer.length - wantedByteCount) < 50000);

makeTestStores(({ stores, databaseFilePath }) => {
	stores.saveForgeResult({ blockList: [bigBlock], vectorList: [], producedBy: 'x' }, (err) => checkEqual('saved', err, ''));

	stores.getBlock({ schemaBlockRefId: bigBlock.schemaBlockRefId }, (err, blockRow) => {
		checkEqual('opened', err, '');
		checkTrue('the same bytes', bigBuffer.equals(blockRow.blockBuffer));
	});

	const database = new Database(databaseFilePath, { readonly: true });
	checkEqual('the column holds text', database.prepare('SELECT typeof(text) FROM blocks').pluck().get(), 'text');
	database.close();

	const tooBig = { ...bigBlock, subject: 'toobig@1_base', schemaBlockRefId: 'x', blockBuffer: Buffer.alloc(largestByteCount + 1) };
	stores.saveForgeResult({ blockList: [tooBig], vectorList: [], producedBy: 'x' }, (err) =>
		checkIncludes('one byte too many', err, 'toobig@1_base has 536800001 bytes, and the most that can be saved is 536800000'),
	);
	stores.close();
});

finish();
