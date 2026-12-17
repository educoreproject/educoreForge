'use strict';

// L4: a write that should only add. Every row of the file before is in the file after, at the same rowid, every
// column the same; and the rows added are only in the tables named, each counted. Read-only, with SQLite's own
// EXCEPT over the two files attached together, so no row is held in memory.
//
//     node devTools/benchTests/checkOnlyAdded.js --beforeFilePath=<copy before> --afterFilePath=<the file after>
//         --addedTableList=layerVersions,layerStatusChanges,derivedLayerVersionCounts,derivedIndexedSources[,agents]
//
// It prints, per table, the rows before, after and added; and fails on a row lost or changed, or a row added to
// a table not named.

const fs = require('fs');
const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');

const { values } = commandLineParser.getParameters();
const [beforeFilePath] = values.beforeFilePath || [];
const [afterFilePath] = values.afterFilePath || [];
const addedTableList = values.addedTableList || [];

if (![beforeFilePath, afterFilePath].every((filePath) => filePath && fs.existsSync(filePath)) || beforeFilePath === afterFilePath) {
	process.stderr.write('give --beforeFilePath and --afterFilePath, two files that exist, and --addedTableList\n');
	process.exit(1);
}

const database = new Database(afterFilePath, { readonly: true, fileMustExist: true });
// a connection opened read-only attaches read-only
database.prepare('ATTACH DATABASE ? AS beforeFile').run(beforeFilePath);
const tableNameList = database
	.prepare("SELECT name FROM beforeFile.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' ORDER BY name")
	.pluck()
	.all();
const afterTableNameList = database.prepare("SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' ORDER BY name").pluck().all();
const differenceList = [];
if (JSON.stringify(afterTableNameList) !== JSON.stringify(tableNameList)) {
	differenceList.push(`the tables differ: before ${tableNameList.join(',')}; after ${afterTableNameList.join(',')}`);
}

tableNameList.forEach((tableName) => {
	const beforeCount = database.prepare(`SELECT count(*) FROM beforeFile.${tableName}`).pluck().get();
	const afterCount = database.prepare(`SELECT count(*) FROM main.${tableName}`).pluck().get();
	const lostCount = database.prepare(`SELECT count(*) FROM (SELECT rowid, * FROM beforeFile.${tableName} EXCEPT SELECT rowid, * FROM main.${tableName})`).pluck().get();
	const addedCount = afterCount - beforeCount;
	process.stdout.write(`${tableName}: ${beforeCount} before, ${afterCount} after, ${addedCount} added\n`);
	if (lostCount > 0) {
		differenceList.push(`${tableName}: ${lostCount} rows of the file before are not in the file after, as they were`);
	}
	if (addedCount !== 0 && !addedTableList.includes(tableName)) {
		differenceList.push(`${tableName}: ${addedCount} rows added, and it is not a table named in --addedTableList`);
	}
});

database.close();
differenceList.forEach((differenceText) => process.stdout.write(`  ${differenceText}\n`));
process.stdout.write(differenceList.length ? 'FAILED\n' : 'pass\n');
process.exitCode = differenceList.length ? 1 : 0;
