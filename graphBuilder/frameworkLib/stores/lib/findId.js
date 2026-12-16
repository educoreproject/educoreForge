'use strict';

// Finds the whole ID that begins with the characters a person gave.

const { attempt } = require('./attempt');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const fewestCharacters = 8;

const tableNameByKind = { block: 'blocks', manifest: 'manifests' };

const moduleFunction =
	({ moduleName } = {}) =>
	({ database }) => {
		const findId = ({ kind, shortId }, callback) => {
			if (!shortId || shortId.length < fewestCharacters) {
				callback(`${moduleName}: ${shortId} is too short. Give the first ${fewestCharacters} characters of the ID or more`);
				return;
			}
			const readIds = () =>
				database
					.prepare(`SELECT refId FROM ${tableNameByKind[kind]} WHERE substr(refId, 1, length(?)) = ? ORDER BY refId`)
					.pluck()
					.all(shortId, shortId);

			attempt({ doing: `${moduleName}: looking for ${kind} ${shortId}`, work: readIds }, (err, foundList) => {
				if (err) {
					callback(err);
					return;
				}
				if (foundList.length === 0) {
					callback(`${moduleName}: there is no ${kind} whose ID begins with ${shortId}`);
					return;
				}
				if (foundList.length > 1) {
					callback(`${moduleName}: more than one ${kind} has an ID that begins with ${shortId}: ${foundList.join(', ')}`);
					return;
				}
				callback('', foundList[0]);
			});
		};

		return { findId };
	};

module.exports = moduleFunction({ moduleName });
