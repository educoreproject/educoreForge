'use strict';

// Copies the saved embeddings from the file of their own into the working database: the same table,
// the same index, the same seq. Then compares every row. The old file is only read.
//
//     node devTools/prepareDatabase/moveEmbeddingCache.js --databaseFilePath=PATH --embeddingFilePath=PATH

const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { attempt, attemptTransaction } = require('../../frameworkLib/stores/lib/attempt');

const { values } = commandLineParser.getParameters();
const [databaseFilePath] = values.databaseFilePath || [];
const [embeddingFilePath] = values.embeddingFilePath || [];

const taskList = new taskListPlus();

taskList.push((args, next) => {
	next(databaseFilePath && embeddingFilePath ? '' : 'give --databaseFilePath and --embeddingFilePath', args);
});

// --------------------------------------------------
// OPEN BOTH

taskList.push((args, next) => {
	const openBoth = () => {
		const database = new Database(databaseFilePath, { fileMustExist: true });
		new Database(embeddingFilePath, { fileMustExist: true, readonly: true }).close();
		database.prepare('ATTACH ? AS oldFile').run(embeddingFilePath);
		return database;
	};
	attempt({ doing: 'opening the two files', work: openBoth }, (err, database) => next(err, { ...args, database }));
});

// --------------------------------------------------
// COPY THE TABLE, ITS ROWS AND ITS INDEX

taskList.push((args, next) => {
	const { database } = args;
	const copyTable = () => {
		const definitionList = database
			.prepare("SELECT sql FROM oldFile.sqlite_master WHERE tbl_name = 'vectorCacheEntries' AND sql IS NOT NULL ORDER BY type DESC")
			.pluck()
			.all();
		const isThere = database.prepare("SELECT 1 FROM main.sqlite_master WHERE name = 'vectorCacheEntries'").get();
		if (isThere) {
			return { refusal: 'the database has a table of embeddings already' };
		}
		const [tableDefinition, ...indexDefinitionList] = definitionList;
		database.exec(tableDefinition);
		const { changes } = database
			.prepare('INSERT INTO main.vectorCacheEntries SELECT * FROM oldFile.vectorCacheEntries ORDER BY seq')
			.run();
		indexDefinitionList.forEach((indexDefinition) => database.exec(indexDefinition));
		return { copiedCount: changes };
	};
	console.log(`copying the embeddings of ${embeddingFilePath} into ${databaseFilePath}`);
	attemptTransaction({ database, doing: 'copying', work: copyTable }, (err, outcome) =>
		next(err, { ...args, ...outcome }),
	);
});

// --------------------------------------------------
// COMPARE EVERY ROW

taskList.push((args, next) => {
	const { database } = args;
	const compareRows = () => {
		const sameInEveryColumn = database
			.prepare('PRAGMA oldFile.table_info(vectorCacheEntries)')
			.all()
			.map(({ name }) => `oldRow.${name} IS newRow.${name}`)
			.join(' AND ');
		const countRows = (sql) => database.prepare(`SELECT count(*) FROM ${sql}`).pluck().get();
		return {
			oldCount: countRows('oldFile.vectorCacheEntries'),
			newCount: countRows('main.vectorCacheEntries'),
			sameCount: countRows(
				`oldFile.vectorCacheEntries AS oldRow JOIN main.vectorCacheEntries AS newRow ON newRow.seq = oldRow.seq WHERE ${sameInEveryColumn}`,
			),
		};
	};
	attempt({ doing: 'comparing', work: compareRows }, (err, counts) => {
		if (err) {
			next(err);
			return;
		}
		const { oldCount, newCount, sameCount } = counts;
		console.log(`${oldCount} rows in the old file, ${newCount} in the database, ${sameCount} the same in every column`);
		next(oldCount === newCount && oldCount === sameCount ? '' : 'the rows are not all the same', args);
	});
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		console.error(`moveEmbeddingCache: ${err}`);
		process.exitCode = 1;
		return;
	}
	args.database.close();
});
