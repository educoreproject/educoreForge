'use strict';

// Run as a child process by test-publishing: begins a write on the address file it is given, writes enough
// that SQLite must put pages on the disk, and kills itself before the write is done. That leaves the file
// as a publish killed on a server would: half written, with its journal beside it.

const Database = require('better-sqlite3');

const [addressFilePath] = process.argv.slice(2);
const database = new Database(addressFilePath, { fileMustExist: true });
database.pragma('cache_size = 1');
database.exec('BEGIN IMMEDIATE');
const statement = database.prepare('INSERT INTO agents (agentIri, agentKind, displayName, description) VALUES (?, ?, ?, ?)');
for (let agentIndex = 0; agentIndex < 2000; agentIndex += 1) {
	statement.run(`https://example.org/agent/${agentIndex}`, 'person', `agent ${agentIndex}`, 'x'.repeat(500));
}
process.kill(process.pid, 'SIGKILL');
