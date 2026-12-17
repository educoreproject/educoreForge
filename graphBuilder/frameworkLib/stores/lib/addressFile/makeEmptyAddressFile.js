'use strict';

// Makes an address file with no rows, exactly in the agreed format. It may take the agents from another
// address file, because a publish names its publisher and the publisher must be among them. agentIriList
// takes only the agents named (a file that goes into git must not carry people's records); each must be there.

const fs = require('fs');
const Database = require('better-sqlite3');
const { attempt } = require('../attempt');
const { findSchemaFault } = require('./findSchemaFault');
const { schemaEntryList } = require('./addressFile.format.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// SQLite makes these itself, from the statements that come before them.
const isMadeBySqlite = ({ name, sql }) => sql === null || name.startsWith('sqlite_');

const copyEveryAgent = ({ database }) => database.prepare('INSERT INTO main.agents SELECT * FROM agentFile.agents ORDER BY rowid').run().changes;

const copyNamedAgents = ({ database, agentIriList }) => {
	const placeholderText = agentIriList.map(() => '?').join(', ');
	const statementText = `INSERT INTO main.agents SELECT * FROM agentFile.agents WHERE agentIri IN (${placeholderText}) ORDER BY rowid`;
	return database.prepare(statementText).run(...agentIriList).changes;
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ addressFilePath, agentsFromFilePath, agentIriList }, callback) => {
		if (!addressFilePath) {
			callback(`${moduleName}: no path was given for the new address file`);
			return;
		}
		if (fs.existsSync(addressFilePath)) {
			callback(`${moduleName}: there is already a file ${addressFilePath}`);
			return;
		}
		if (agentIriList !== undefined && (agentsFromFilePath === undefined || !Array.isArray(agentIriList) || agentIriList.length === 0)) {
			callback(`${moduleName}: agentIriList names agents to take from agentsFromFilePath, and needs both, with at least one agent`);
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
				const copiedCount = agentIriList === undefined ? copyEveryAgent({ database }) : copyNamedAgents({ database, agentIriList });
				database.exec('DETACH agentFile');
				if (agentIriList !== undefined && copiedCount !== agentIriList.length) {
					database.close();
					fs.rmSync(addressFilePath);
					return { missingAgentText: `only ${copiedCount} of the ${agentIriList.length} agents named are in ${agentsFromFilePath}` };
				}
			}
			const schemaFault = findSchemaFault({ database });
			database.close();
			return { schemaFault };
		};

		attempt({ doing: `${moduleName}: making ${addressFilePath}`, work: makeFile }, (err, { schemaFault, missingAgentText } = {}) => {
			const faultText = missingAgentText || (schemaFault && `the new file does not match the format: ${schemaFault}`);
			callback(err || (faultText ? `${moduleName}: ${faultText}` : ''), { addressFilePath });
		});
	};

module.exports = { makeEmptyAddressFile: moduleFunction({ moduleName }) };
