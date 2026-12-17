'use strict';

// Asks the record of published addresses one question: is this manifest published? The file belongs
// to the publishing commands. It is opened for reading only, and only while the question is asked.

const Database = require('better-sqlite3');
const { attempt } = require('../attempt');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ publishedAddressFilePath }) => {
		const isManifestPublished = ({ manifestId }, callback) => {
			const readRow = () => {
				const database = new Database(publishedAddressFilePath, { readonly: true, fileMustExist: true });
				try {
					return database.prepare('SELECT 1 FROM publishedManifests WHERE manifestRefId = ?').get(manifestId);
				} finally {
					database.close();
				}
			};

			if (!publishedAddressFilePath) {
				callback(`${moduleName}: no path was given for the file of published addresses`);
				return;
			}
			attempt(
				{ doing: `${moduleName}: asking whether manifest ${manifestId} is published`, work: readRow },
				(err, row) => callback(err, err ? undefined : { published: row !== undefined }),
			);
		};

		return { isManifestPublished };
	};

module.exports = moduleFunction({ moduleName });
