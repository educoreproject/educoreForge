'use strict';

// Opens the working database. It never makes one.

const Database = require('better-sqlite3');
const { attempt } = require('./attempt');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// A paid answer must not be lost to a short wait for another writer.
const busyTimeoutMilliseconds = 60000;

const paidCallsTable = `CREATE TABLE IF NOT EXISTS paidCalls (
	seq            INTEGER PRIMARY KEY AUTOINCREMENT,
	callKind       TEXT NOT NULL,
	provider       TEXT NOT NULL,
	model          TEXT NOT NULL,
	inputTokens    INTEGER NOT NULL,
	outputTokens   INTEGER NOT NULL,
	dollars        REAL NOT NULL,
	outcome        TEXT NOT NULL,
	requestHash    TEXT,
	itemCount      INTEGER NOT NULL,
	refusedText    TEXT,
	recipeName     TEXT,
	createdAt      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)`;

const moduleFunction =
	({ moduleName } = {}) =>
	({ databaseFilePath }, callback) => {
		// Without a path, SQLite would open an empty database of its own and say nothing.
		if (!databaseFilePath) {
			callback(`${moduleName}: no database path was given`);
			return;
		}

		const openToWrite = () => {
			const database = new Database(databaseFilePath, { fileMustExist: true, timeout: busyTimeoutMilliseconds });
			database.pragma('journal_mode = WAL');
			database.pragma('synchronous = FULL');
			// On a Mac only this makes the drive empty its own cache, so that a power cut loses nothing.
			database.pragma('fullfsync = ON');
			database.pragma('foreign_keys = ON');
			database.exec(paidCallsTable);
			return database;
		};
		attempt({ doing: `${moduleName}: opening ${databaseFilePath}`, work: openToWrite }, callback);
	};

module.exports = { openDatabase: moduleFunction({ moduleName }) };
