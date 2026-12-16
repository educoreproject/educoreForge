'use strict';

// Saved decisions: reading them. They are saved with the block that names them, by saveResults.

const { attempt } = require('./attempt');
const { readAsBytes } = require('./bigText');
const { sha256 } = require('./sha256');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ database }) => {
		// The hash is enough here: the text was validated when it was saved, and to validate the largest
		// again takes seconds. Some rows are a person's own tables, which have no validator.
		const getDecisions = ({ decisionBlockHash }, callback) => {
			const readRow = () =>
				database
					.prepare(
						`SELECT pairKey, ${readAsBytes('frozenText')} AS decisionBuffer FROM decisionBlocks WHERE decisionBlockHash = ?`,
					)
					.get(decisionBlockHash);

			attempt({ doing: `${moduleName}: reading decisions ${decisionBlockHash}`, work: readRow }, (err, row) => {
				if (err) {
					callback(err);
					return;
				}
				if (!row) {
					callback(`${moduleName}: there are no decisions ${decisionBlockHash}`);
					return;
				}
				const textHash = sha256(row.decisionBuffer);
				if (textHash !== decisionBlockHash) {
					callback(`${moduleName}: the text of decisions ${decisionBlockHash} (${row.pairKey}) has the hash ${textHash}`);
					return;
				}
				callback('', row);
			});
		};

		return { getDecisions };
	};

module.exports = moduleFunction({ moduleName });
