'use strict';

// SIBLING CODE, ON PURPOSE. The educore website's reader of this file makes its own check of the tables
// (educore/system/code/server/lib/edc-resolver/). Both follow addressFile.format.json, which the two projects agree.

// Compares an open address file with the format: every entry of sqlite_master, in order and text for
// text, the journal mode and the format number. Gives a sentence, or an empty text when they agree.

const { schemaEntryList, journalMode, userVersionList } = require('./addressFile.format.json');

const entryText = ({ type, name, tableName, sql }) => `${type} ${name} on ${tableName}: ${sql === null ? '(made by SQLite)' : sql}`;

const findSchemaFault = ({ database }) => {
	const heldEntryList = database.prepare('SELECT type, name, tbl_name AS tableName, sql FROM sqlite_master ORDER BY rowid').all();
	const differentIndex = schemaEntryList.findIndex((formatEntry, index) => {
		const heldEntry = heldEntryList[index];
		return !heldEntry || ['type', 'name', 'tableName', 'sql'].some((fieldName) => heldEntry[fieldName] !== formatEntry[fieldName]);
	});
	if (differentIndex !== -1) {
		const heldEntry = heldEntryList[differentIndex];
		return `entry ${differentIndex + 1} of its tables should be ${entryText(schemaEntryList[differentIndex])}, and is ${heldEntry ? entryText(heldEntry) : 'not there'}`;
	}
	if (heldEntryList.length > schemaEntryList.length) {
		return `it has ${heldEntryList.length - schemaEntryList.length} entries the format does not have, the first ${entryText(heldEntryList[schemaEntryList.length])}`;
	}
	const heldJournalMode = database.pragma('journal_mode', { simple: true });
	if (heldJournalMode !== journalMode) {
		return `its journal mode is ${heldJournalMode}, and the format's is ${journalMode}`;
	}
	const heldUserVersion = database.pragma('user_version', { simple: true });
	if (!userVersionList.includes(heldUserVersion)) {
		return `its format number (user_version) is ${heldUserVersion}, and this program knows ${userVersionList.join(' and ')}`;
	}
	return '';
};

module.exports = { findSchemaFault };
