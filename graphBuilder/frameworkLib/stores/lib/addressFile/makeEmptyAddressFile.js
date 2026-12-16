'use strict';

// Makes an address file with no rows, exactly in the agreed format. It may take the agents from another
// address file, because a publish names its publisher and the publisher must be among them.

const fs = require('fs');
const Database = require('better-sqlite3');
const { attempt } = require('../attempt');
const { findSchemaFault } = require('./findSchemaFault');
const { schemaEntryList } = require('./addressFile.format.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// SQLite makes these itself, from the statements that come before them.
const isMadeBySqlite = ({ name, sql }) => sql === null || name.startsWith('sqlite_');

const moduleFunction =
	({ moduleName } = {}) =>
	({ addressFilePath, agentsFromFilePath }, callback) => {
		if (!addressFilePath) {
			callback(`${moduleName}: no path was given for the new address file`);
			return;
		}
		if (fs.existsSync(addressFilePath)) {
			callback(`${moduleName}: there is already a file ${addressFilePath}`);
			return;
		}
		if (agentsFromFilePath !== undefined && !fs.existsSync(agentsFromFilePath)) {
			callback(`${moduleName}: there is no file ${agentsFromFilePath} to take the agents from`);
			return;
		}

		const makeFile = () => {
			const database = new Database(addressFilePath);
			database.exec('BEGIN');
			schemaEntryList.filter((entry) => !isMadeBySqlite(entry)).forEach(({ sql }) => database.exec(sql));
			database.exec('COMMIT');
			if (agentsFromFilePath !== undefined) {
				database.prepare('ATTACH ? AS agentFile').run(agentsFromFilePath);
				database.exec('INSERT INTO main.agents SELECT * FROM agentFile.agents ORDER BY rowid');
				database.exec('DETACH agentFile');
			}
			const schemaFault = findSchemaFault({ database });
			database.close();
			return schemaFault;
		};

		attempt({ doing: `${moduleName}: making ${addressFilePath}`, work: makeFile }, (err, schemaFault) => {
			callback(err || (schemaFault ? `${moduleName}: the new file does not match the format: ${schemaFault}` : ''), { addressFilePath });
		});
	};

module.exports = { makeEmptyAddressFile: moduleFunction({ moduleName }) };
