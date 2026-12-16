'use strict';

// Blocks: reading them.

const { attempt } = require('./attempt');
const { readAsBytes } = require('./bigText');
const { sha256 } = require('./sha256');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const rowColumnText =
	'refId, kind, subject, version, requires, producedBy, createdAt, octet_length(text) AS byteCount';

const moduleFunction =
	({ moduleName } = {}) =>
	({ database }) => {
		const rowToResult = (row) => ({
			schemaBlockRefId: row.refId,
			blockType: row.kind,
			subject: row.subject,
			version: row.version,
			requiredSchemaBlockRefIdList: JSON.parse(row.requires),
			producedBy: row.producedBy,
			createdAt: row.createdAt,
			byteCount: row.byteCount,
			...(row.blockBuffer && { blockBuffer: row.blockBuffer }),
		});

		// --------------------------------------------------
		// ONE BLOCK, WITH ITS TEXT

		const getBlock = ({ schemaBlockRefId }, callback) => {
			const readBlockRow = () => {
				const row = database
					.prepare(`SELECT ${rowColumnText}, ${readAsBytes('text')} AS blockBuffer FROM blocks WHERE refId = ?`)
					.get(schemaBlockRefId);
				return row && rowToResult(row);
			};

			attempt({ doing: `${moduleName}: reading block ${schemaBlockRefId}`, work: readBlockRow }, (err, blockRow) => {
				if (err) {
					callback(err);
					return;
				}
				if (!blockRow) {
					callback(`${moduleName}: there is no block ${schemaBlockRefId}`);
					return;
				}
				const textHash = sha256(blockRow.blockBuffer);
				if (textHash !== schemaBlockRefId) {
					callback(`${moduleName}: the text of block ${schemaBlockRefId} (${blockRow.subject}) has the hash ${textHash}`);
					return;
				}
				callback('', blockRow);
			});
		};

		// --------------------------------------------------
		// ROWS WITHOUT THE TEXT
		// The listed blocks in the order of the list, or all of them, the newest first.

		const getBlockRowList = ({ schemaBlockRefIdList } = {}, callback) => {
			const readRows = () => {
				if (!schemaBlockRefIdList) {
					return database.prepare(`SELECT ${rowColumnText} FROM blocks ORDER BY createdAt DESC, rowid DESC`).all().map(rowToResult);
				}
				const statement = database.prepare(`SELECT ${rowColumnText} FROM blocks WHERE refId = ?`);
				return schemaBlockRefIdList.map((schemaBlockRefId) => {
					const row = statement.get(schemaBlockRefId);
					return row && rowToResult(row);
				});
			};

			attempt({ doing: `${moduleName}: reading the list of blocks`, work: readRows }, (err, rowList) => {
				if (err) {
					callback(err);
					return;
				}
				const missingList = (schemaBlockRefIdList || []).filter((schemaBlockRefId, index) => !rowList[index]);
				if (missingList.length > 0) {
					callback(`${moduleName}: there is no block ${missingList.join(', ')}`);
					return;
				}
				callback('', rowList);
			});
		};

		// --------------------------------------------------
		// EARLIER BLOCKS FOR THE SAME PAIR, THE OLDEST FIRST

		const findRelationshipBlocks = ({ subject, requiredSchemaBlockRefIdList }, callback) => {
			const readRows = () =>
				database
					.prepare(`SELECT ${rowColumnText} FROM blocks WHERE subject = ? AND requires = ? ORDER BY createdAt, rowid`)
					.all(subject, JSON.stringify([...requiredSchemaBlockRefIdList].sort()))
					.map(rowToResult);

			attempt({ doing: `${moduleName}: looking for blocks named ${subject}`, work: readRows }, callback);
		};

		return { getBlock, getBlockRowList, findRelationshipBlocks };
	};

module.exports = moduleFunction({ moduleName });
