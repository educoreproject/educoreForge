'use strict';

// Blocks and the vectors they point to.

const crypto = require('crypto');
const { attempt } = require('./attempt');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const rowColumnText = 'refId, kind, subject, version, requires, producedBy, createdAt';

const moduleFunction =
	({ moduleName } = {}) =>
	({ database }) => {
		const rowToResult = (row) => ({
			schemaBlockRefId: row.refId,
			blockType: row.kind,
			subject: row.subject,
			version: row.version,
			requiredSchemaBlockRefIdList: row.requires === null ? null : JSON.parse(row.requires),
			producedBy: row.producedBy,
			createdAt: row.createdAt,
		});

		// --------------------------------------------------
		// ONE BLOCK, WITH ITS TEXT

		const getBlock = ({ schemaBlockRefId }, callback) => {
			const readRow = () =>
				database
					.prepare(`SELECT ${rowColumnText}, CAST(text AS BLOB) AS blockBuffer FROM blocks WHERE refId = ?`)
					.get(schemaBlockRefId);

			attempt({ doing: `${moduleName}: reading block ${schemaBlockRefId}`, work: readRow }, (err, row) => {
				if (err) {
					callback(err);
					return;
				}
				if (!row) {
					callback(`${moduleName}: there is no block ${schemaBlockRefId}`);
					return;
				}
				const textHash = crypto.createHash('sha256').update(row.blockBuffer).digest('hex');
				if (textHash !== schemaBlockRefId) {
					callback(`${moduleName}: the text of block ${schemaBlockRefId} (${row.subject}) has the hash ${textHash}`);
					return;
				}
				callback('', { ...rowToResult(row), blockBuffer: row.blockBuffer });
			});
		};

		return { getBlock };
	};

module.exports = moduleFunction({ moduleName });
