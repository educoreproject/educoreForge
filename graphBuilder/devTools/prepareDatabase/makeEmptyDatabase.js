'use strict';

// Makes a working database with nothing in it, for someone who has no copy of another one.
//
//     node devTools/prepareDatabase/makeEmptyDatabase.js --newFolder=PATH
//
// In the new folder there will be the working database, a file of published addresses that has none,
// and graphBuilderSettings.ini. Set GRAPHBUILDER_SETTINGS to it.
//
// It needs no key. Forging does, the first time: an empty database has no saved embeddings.

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { attempt } = require('../../frameworkLib/stores/lib/attempt');
const { makeEmptyAddressFile } = require('../../frameworkLib/stores/stores');

// The small tests of the stores make their databases from the same file.
const tablesFilePath = path.join(__dirname, '../../frameworkLib/stores/test/databaseTables.sql');
const firstSettingsFilePath = path.join(__dirname, 'firstSettings.ini');


const { values } = commandLineParser.getParameters();
const [givenFolder] = values.newFolder || [];

const taskList = new taskListPlus();

taskList.push((args, next) => {
	if (!givenFolder) {
		next('give --newFolder');
		return;
	}
	const newFolder = path.resolve(givenFolder);
	const inNewFolder = (fileName) => path.join(newFolder, fileName);
	const filePaths = {
		databaseFilePath: inNewFolder('graphBuilderSupport.sqlite'),
		publishedAddressFilePath: inNewFolder('publishedAddresses.sqlite'),
		settingsFilePath: inNewFolder('graphBuilderSettings.ini'),
	};
	const foundList = Object.values(filePaths).filter((filePath) => fs.existsSync(filePath));
	next(foundList.length > 0 ? `there is already ${foundList.join(' and ')}` : '', { ...args, newFolder, ...filePaths });
});

// --------------------------------------------------
// THE THREE FILES
// The file of published addresses is made in the format the website reads, with no rows.

const makeDatabase = ({ filePath, tablesText }) => {
	const database = new Database(filePath);
	database.exec(tablesText);
	database.close();
};

taskList.push((args, next) => {
	const { newFolder, databaseFilePath, publishedAddressFilePath, settingsFilePath } = args;
	const makeFiles = () => {
		fs.mkdirSync(newFolder, { recursive: true });
		makeDatabase({ filePath: databaseFilePath, tablesText: fs.readFileSync(tablesFilePath, 'utf8') });
		fs.writeFileSync(settingsFilePath, fs.readFileSync(firstSettingsFilePath, 'utf8').replaceAll('NEW_FOLDER', () => newFolder));
	};
	attempt({ doing: `making a database in ${newFolder}`, work: makeFiles }, (err) => next(err, args));
});

taskList.push((args, next) => {
	makeEmptyAddressFile({ addressFilePath: args.publishedAddressFilePath }, (err) => next(err, args));
});

pipeRunner(taskList.getList(), {}, (err, { settingsFilePath } = {}) => {
	if (err) {
		console.error(`makeEmptyDatabase: ${err}`);
		process.exitCode = 1;
		return;
	}
	console.log(`export GRAPHBUILDER_SETTINGS=${settingsFilePath}`);
});
