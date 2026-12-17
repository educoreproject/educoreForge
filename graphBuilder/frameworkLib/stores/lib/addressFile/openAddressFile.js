'use strict';

// Opens the published address file, to read or to write, and only if its tables are exactly the format's.
// The file is never made here: makeEmptyAddressFile does that.

const fs = require('fs');
const Database = require('better-sqlite3');
const { attempt } = require('../attempt');
const { findSchemaFault } = require('./findSchemaFault');
const makeAddressFileWriter = require('./addressFileWriter');
const makeAddressFileReader = require('./addressFileReader');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// A publish can wait a while for a reader to let go.
const busyTimeoutMilliseconds = 60000;

const openingByAccessMode = {
	read: { readonly: true },
	write: { readonly: false },
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ addressFilePath, accessMode }, callback) => {
		const opening = openingByAccessMode[accessMode];
		if (!opening) {
			callback(`${moduleName}: accessMode is ${accessMode}, and it must be one of ${Object.keys(openingByAccessMode).join(', ')}`);
			return;
		}
		if (!addressFilePath) {
			callback(`${moduleName}: no path was given for the address file`);
			return;
		}
		// A write leaves its journal beside the file while it runs, and leaves it there if it is stopped halfway,
		// with the file half written. Only a writer can roll that back; a reader, like the website, can't read
		// the file until one has. Never copy such a file anywhere: without its journal it is damaged.
		const journalFilePath = `${addressFilePath}-journal`;
		if (opening.readonly && fs.existsSync(journalFilePath)) {
			callback(`${moduleName}: ${addressFilePath} has a journal beside it (${journalFilePath}): a write is running, or one was stopped halfway. If none is running, open it to write once, and the stopped write is undone`);
			return;
		}

		const openAndCheck = () => {
			const database = new Database(addressFilePath, { ...opening, fileMustExist: true, timeout: busyTimeoutMilliseconds });
			const schemaFault = findSchemaFault({ database });
			if (schemaFault) {
				database.close();
				return { schemaFault };
			}
			if (!opening.readonly) {
				database.pragma('synchronous = FULL');
				database.pragma('fullfsync = ON');
				database.pragma('foreign_keys = ON');
			}
			return { database };
		};

		attempt({ doing: `${moduleName}: opening ${addressFilePath}`, work: openAndCheck }, (err, { schemaFault, database } = {}) => {
			if (err || schemaFault) {
				callback(err || `${moduleName}: ${addressFilePath} is not an address file of the agreed format: ${schemaFault}`);
				return;
			}
			callback('', {
				...makeAddressFileReader({ database }),
				...(opening.readonly ? {} : makeAddressFileWriter({ database })),
				close: () => database.close(),
			});
		});
	};

module.exports = { openAddressFile: moduleFunction({ moduleName }) };
