'use strict';

// Another program holds the database for half a second. A save has to wait for it, and then succeed.

const { spawn } = require('child_process');
const { checkEqual, checkTrue, finish } = require('../../../test/testKit');
const { makeTestStores } = require('./makeTestStores');
const { makeBaseBlock } = require('../../validators/test/madeUpThings');

const heldMilliseconds = 500;

// It runs in a process of its own, because the waiting save stops everything in this one.
const holderText = `
	const database = new (require('better-sqlite3'))(process.argv[1]);
	database.exec('BEGIN IMMEDIATE');
	process.stdout.write('held');
	setTimeout(() => database.exec('COMMIT'), ${heldMilliseconds});
`;

makeTestStores(({ stores, databaseFilePath }) => {
	const holder = spawn(process.execPath, ['-e', holderText, databaseFilePath], {
		cwd: __dirname,
		stdio: ['ignore', 'pipe', 'inherit'],
	});

	holder.stdout.once('data', () => {
		const startTime = Date.now();
		const blockList = [makeBaseBlock({ standardKey: 'ant' })];
		stores.saveForgeResult({ blockList, vectorList: [], producedBy: 'x' }, (err) => {
			checkEqual('it was saved', err, '');
			checkTrue('it did wait', Date.now() - startTime > heldMilliseconds / 2);
			stores.close();
			finish();
		});
	});
});
