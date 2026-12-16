'use strict';

// Makes a copy of the database of one's own, and a settings file that names it.
//
//     node devTools/prepareDatabase/copyDatabase.js --settingsFilePath=PATH --newFolder=PATH [-withoutBlocks]
//
// The settings file says which database to copy. In the new folder there will be the working
// database, the file of published addresses and graphBuilderSettings.ini, the same as the old one
// except for its paths. Set GRAPHBUILDER_SETTINGS to it.
//
// The files are cloned, which takes no time and no space until one of them is changed.
//
// -withoutBlocks leaves out the blocks, vectors, manifests and decisions, and keeps everything that
// was paid for. Whatever is in such a copy after a run, the run made.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const Database = require('better-sqlite3');
const commandLineParser = require('qtools-parse-command-line');
const configFileProcessor = require('qtools-config-file-processor');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { attempt } = require('../../frameworkLib/stores/lib/attempt');

const emptiedTableNameList = ['blocks', 'vectors', 'manifests', 'manifestBlocks', 'decisionBlocks'];

// The settings reader drops a name with nothing after it. Two quotes say that it is empty on purpose.
const nameWithoutValue = /^(\w+)[ \t]*=[ \t]*$/gm;

const { values, switches } = commandLineParser.getParameters();
const [settingsFilePath] = values.settingsFilePath || [];
const [newFolder] = values.newFolder || [];

const taskList = new taskListPlus();

// --------------------------------------------------
// READ THE OLD SETTINGS

taskList.push((args, next) => {
	if (!settingsFilePath || !newFolder) {
		next('give --settingsFilePath and --newFolder');
		return;
	}
	if (!fs.existsSync(settingsFilePath)) {
		next(`there is no file ${settingsFilePath}`);
		return;
	}
	const { databaseFilePath, publishedAddressFilePath } = configFileProcessor.getConfig(settingsFilePath).stores;
	const inNewFolder = (filePath) => path.join(path.resolve(newFolder), path.basename(filePath));
	next('', {
		...args,
		databaseFilePath,
		publishedAddressFilePath,
		newPathBySettingName: {
			databaseFilePath: inNewFolder(databaseFilePath),
			publishedAddressFilePath: inNewFolder(publishedAddressFilePath),
			promotionResultFolder: inNewFolder('promotionResults'),
			downloadFolder: inNewFolder('downloads'),
		},
	});
});

// --------------------------------------------------
// LOOK BEFORE COPYING
// A database that another program has open may keep its last changes in a second file, and a copy
// would miss them.

taskList.push((args, next) => {
	const { databaseFilePath, newPathBySettingName } = args;
	const changeFilePath = `${databaseFilePath}-wal`;
	if (fs.existsSync(changeFilePath) && fs.statSync(changeFilePath).size > 0) {
		next(`${databaseFilePath} is in use: ${changeFilePath} is not empty`);
		return;
	}
	if (fs.existsSync(newPathBySettingName.databaseFilePath)) {
		next(`there is a database in ${newFolder} already`);
		return;
	}
	next('', args);
});

// --------------------------------------------------
// COPY THE FILES

const cloneFile = ({ oldPath, newPath }) => {
	execFileSync('/bin/cp', ['-c', oldPath, newPath]);
	execFileSync('/bin/chmod', ['u+w', newPath]);
};

// A new file with the same tables, filled except for the ones that are left empty.
const copyPaidTables = ({ oldPath, newPath }) => {
	const database = new Database(newPath);
	database.prepare('ATTACH ? AS oldFile').run(oldPath);
	const definitionList = database
		.prepare("SELECT type, name, sql FROM oldFile.sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid")
		.all();
	const ofType = (wantedType) => definitionList.filter(({ type }) => type === wantedType);

	database.exec('BEGIN');
	ofType('table').forEach(({ sql }) => database.exec(sql));
	ofType('table')
		.map(({ name }) => name)
		.filter((name) => !emptiedTableNameList.includes(name))
		.forEach((name) => {
			const { changes } = database.prepare(`INSERT INTO main."${name}" SELECT * FROM oldFile."${name}" ORDER BY rowid`).run();
			console.log(`${name}: ${changes} rows`);
		});
	[...ofType('index'), ...ofType('trigger')].forEach(({ sql }) => database.exec(sql));
	database.exec('COMMIT');
	database.close();
};

taskList.push((args, next) => {
	const { databaseFilePath, publishedAddressFilePath, newPathBySettingName } = args;
	const copyDatabaseFile = switches.withoutBlocks ? copyPaidTables : cloneFile;
	const copyFiles = () => {
		fs.mkdirSync(newFolder, { recursive: true });
		copyDatabaseFile({ oldPath: databaseFilePath, newPath: newPathBySettingName.databaseFilePath });
		cloneFile({ oldPath: publishedAddressFilePath, newPath: newPathBySettingName.publishedAddressFilePath });
	};
	attempt({ doing: `copying ${databaseFilePath}`, work: copyFiles }, (err) => next(err, args));
});

// --------------------------------------------------
// WRITE THE NEW SETTINGS

taskList.push((args, next) => {
	const { newPathBySettingName } = args;
	const newSettingsFilePath = path.join(path.resolve(newFolder), 'graphBuilderSettings.ini');
	const settingsText = Object.entries(newPathBySettingName).reduce(
		(text, [settingName, newPath]) => text.replace(new RegExp(`^${settingName}\\s*=.*$`, 'm'), `${settingName}=${newPath}`),
		fs.readFileSync(settingsFilePath, 'utf8'),
	).replace(nameWithoutValue, "$1=''");
	fs.writeFileSync(newSettingsFilePath, settingsText);
	console.log(`export GRAPHBUILDER_SETTINGS=${newSettingsFilePath}`);
	next('', args);
});

pipeRunner(taskList.getList(), {}, (err) => {
	if (err) {
		console.error(`copyDatabase: ${err}`);
		process.exitCode = 1;
	}
});
