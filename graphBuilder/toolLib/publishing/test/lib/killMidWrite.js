'use strict';

// Run as a child process by test-publishing: begins a write and kills itself before it is done, writing
// enough first that SQLite must put pages on the disk.
//
//     node killMidWrite.js direct <addressFilePath>    writes in the file itself, as the old program did: it is
//                                                      left half written, with its journal beside it
//     node killMidWrite.js byCopy <addressFilePath>    goes through writeByCopy, as publishing does, and is
//                                                      killed while writing into the clone

const Database = require('better-sqlite3');
const { writeByCopy } = require('../../lib/writeByCopy');

const [writeWay, addressFilePath] = process.argv.slice(2);

const writeAndDie = (filePath) => {
	const database = new Database(filePath, { fileMustExist: true });
	database.pragma('cache_size = 1');
	database.exec('BEGIN IMMEDIATE');
	const statement = database.prepare('INSERT INTO agents (agentIri, agentKind, displayName, description) VALUES (?, ?, ?, ?)');
	for (let agentIndex = 0; agentIndex < 2000; agentIndex += 1) {
		statement.run(`https://example.org/agent/${agentIndex}`, 'person', `agent ${agentIndex}`, 'x'.repeat(500));
	}
	process.kill(process.pid, 'SIGKILL');
};

const writeWayByName = {
	direct: () => writeAndDie(addressFilePath),
	byCopy: () =>
		writeByCopy({ addressFilePath, dryRun: false, write: ({ copyFilePath }) => writeAndDie(copyFilePath), readBack: () => {} }, (err) => {
			process.stderr.write(`killMidWrite: writeByCopy ended without being killed: ${err}\n`);
			process.exit(2);
		}),
};

if (!writeWayByName[writeWay]) {
	process.stderr.write(`killMidWrite: the way ${writeWay} is not one of ${Object.keys(writeWayByName).join(', ')}\n`);
	process.exit(2);
}
writeWayByName[writeWay]();
