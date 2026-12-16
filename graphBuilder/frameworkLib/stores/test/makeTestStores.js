'use strict';

// Makes a new database file for one test, in a folder that goes when the test ends.

const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { openStores } = require('../stores');

const makeTestFolder = () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'graphBuilderStores-'));
	process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));

	const databaseFilePath = path.join(folder, 'working.sqlite');
	const database = new Database(databaseFilePath);
	database.exec(fs.readFileSync(path.join(__dirname, 'databaseTables.sql'), 'utf8'));
	database.close();

	const publishedAddressFilePath = path.join(folder, 'published.sqlite');
	const publishedAddressDatabase = new Database(publishedAddressFilePath);
	publishedAddressDatabase.exec('CREATE TABLE publishedManifests (manifestRefId TEXT PRIMARY KEY)');
	publishedAddressDatabase.close();

	return { databaseFilePath, publishedAddressFilePath };
};

// The rows of a table, read by a connection of the test's own.
const countRows = ({ databaseFilePath, tableName }) => {
	const database = new Database(databaseFilePath, { readonly: true });
	const rowCount = database.prepare(`SELECT count(*) FROM ${tableName}`).pluck().get();
	database.close();
	return rowCount;
};

const makeTestStores = (callback) => {
	const filePaths = makeTestFolder();
	openStores(filePaths, (err, stores) => {
		if (err) {
			throw new Error(err);
		}
		callback({ stores, ...filePaths });
	});
};

module.exports = { makeTestStores, makeTestFolder, countRows };
