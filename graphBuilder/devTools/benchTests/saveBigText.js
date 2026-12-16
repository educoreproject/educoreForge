'use strict';

// Saves a block of 530,000,000 bytes in a new database, opens it and compares the bytes. Then tries
// one byte over the limit, which must be refused by name. The text is no real block: only its size
// matters here. Run it alone: it needs about 2 GB of memory.
//
//     node devTools/benchTests/saveBigText.js

const Database = require('better-sqlite3');
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../test/testKit');
const { makeTestStores, makeBaseBlock } = require('../../frameworkLib/stores/test/makeTestStores');
const { largestByteCount } = require('../../frameworkLib/stores/lib/bigText');
const { sha256 } = require('../../frameworkLib/stores/lib/sha256');

console.log('saving and opening a text of 530,000,000 bytes');

const bigBuffer = Buffer.alloc(530000000, 'é line\n');
const bigBlock = { ...makeBaseBlock({ standardKey: 'big' }), blockBuffer: bigBuffer, schemaBlockRefId: sha256(bigBuffer) };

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
		checkIncludes('one byte too many', err, 'toobig@1_base has 536870889 bytes, and the most that can be saved is 536870888'),
	);
	stores.close();
});

finish();
