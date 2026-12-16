'use strict';

// Opens the working database once and hands out every method that uses it.

const Database = require('better-sqlite3');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { attempt } = require('./lib/attempt');
const makeBlockStore = require('./lib/blockStore');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const busyTimeoutMilliseconds = 60000;

const moduleFunction =
	({ moduleName } = {}) =>
	({ databaseFilePath }, callback) => {
		const taskList = new taskListPlus();

		// --------------------------------------------------
		// OPEN THE DATABASE

		taskList.push((args, next) => {
			const openDatabase = () => {
				const database = new Database(args.databaseFilePath, {
					fileMustExist: true,
					timeout: busyTimeoutMilliseconds,
				});
				database.pragma('journal_mode = WAL');
				database.pragma('foreign_keys = ON');
				return database;
			};
			attempt(
				{ doing: `${moduleName}: opening ${args.databaseFilePath}`, work: openDatabase },
				(err, database) => next(err, { ...args, database }),
			);
		});

		// --------------------------------------------------
		// MAKE THE METHODS

		taskList.push((args, next) => {
			const { database } = args;
			const stores = {
				...makeBlockStore({ database }),
				close: () => database.close(),
			};
			next('', { ...args, stores });
		});

		pipeRunner(taskList.getList(), { databaseFilePath }, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			callback('', args.stores);
		});
	};

module.exports = { openStores: moduleFunction({ moduleName }) };
