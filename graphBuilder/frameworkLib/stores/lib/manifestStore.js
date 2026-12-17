'use strict';

// Manifests and their members.

const { attempt, attemptTransaction } = require('./attempt');
const { requireValid } = require('./requireValid');
const { findFault } = require('../../validators/lib/findFault');
const { manifestIdFor } = require('../../validators/manifest/lib/manifestId');
const manifestValidator = require('../../validators/manifest/manifest');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const manifestColumnText = `refId AS manifestId, name, description, recipeName, recipeHash, recipeFileName,
	basedOnManifestRefId AS basedOnManifestId, createdAt`;

// A column without a value is a field that is absent.
const withoutNulls = (row) => Object.fromEntries(Object.entries(row).filter(([, columnValue]) => columnValue !== null));

const moduleFunction =
	({ moduleName } = {}) =>
	({ database, isManifestPublished }) => {
		const askValidator = ({ manifest }) =>
			findFault({ what: manifest.name, validate: manifestValidator.validate, request: { manifest } });

		// What the validator wants to know of each block is in the block's row.
		const addBlockFacts = ({ requires, ...member }) => ({
			...withoutNulls(member),
			...(requires !== null && { requiredSchemaBlockRefIdList: JSON.parse(requires) }),
		});

		// --------------------------------------------------
		// SAVE

		const saveManifest = ({ memberList, ...manifest }, callback) => {
			const manifestId = manifestIdFor({ memberList });
			const doing = `${moduleName}: saving manifest ${manifestId}`;

			const askAboutMembers = () => {
				const statement = database.prepare('SELECT kind AS blockType, subject, requires FROM blocks WHERE refId = ?');
				const factsList = memberList.map(({ schemaBlockRefId }) => statement.get(schemaBlockRefId));
				const missingList = memberList.filter((member, index) => !factsList[index]);
				if (missingList.length > 0) {
					return `there is no block ${missingList.map(({ schemaBlockRefId }) => schemaBlockRefId).join(', ')}`;
				}
				const positionedList = memberList
					.map(({ schemaBlockRefId, position, description, producedByRecipeName }, index) =>
						addBlockFacts({ schemaBlockRefId, position, description, producedByRecipeName, ...factsList[index] }),
					)
					.sort((first, second) => first.position - second.position);
				return askValidator({ manifest: { ...manifest, manifestId, memberList: positionedList } });
			};

			const saveAll = () => {
				const { changes } = database
					.prepare(
						`INSERT INTO manifests (refId, name, description, recipeName, recipeHash, recipeFileName, basedOnManifestRefId)
						VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (refId) DO NOTHING`,
					)
					.run(
						manifestId,
						manifest.name,
						manifest.description,
						manifest.recipeName,
						manifest.recipeHash,
						manifest.recipeFileName,
						manifest.basedOnManifestId,
					);
				if (changes === 0) {
					return { alreadySaved: true };
				}

				const memberStatement = database.prepare(
					`INSERT INTO manifestBlocks (manifestRefId, schemaBlockRefId, position, description, producedByRecipeName)
					VALUES (?, ?, ?, ?, ?)`,
				);
				memberList.forEach(({ schemaBlockRefId, position, description, producedByRecipeName }) =>
					memberStatement.run(manifestId, schemaBlockRefId, position, description, producedByRecipeName),
				);
				return { alreadySaved: false };
			};

			requireValid({ doing, questionList: [askAboutMembers] }, (faultErr) => {
				if (faultErr) {
					callback(faultErr);
					return;
				}
				attemptTransaction({ database, doing, work: saveAll }, (err, outcome) =>
					callback(err, err ? undefined : { manifestId, alreadySaved: outcome.alreadySaved }),
				);
			});
		};

		// --------------------------------------------------
		// READ

		const getManifest = ({ manifestId }, callback) => {
			const readManifest = () => ({
				manifest: database.prepare(`SELECT ${manifestColumnText} FROM manifests WHERE refId = ?`).get(manifestId),
				memberRowList: database
					.prepare(
						`SELECT schemaBlockRefId, position, manifestBlocks.description, producedByRecipeName,
							kind AS blockType, subject, requires
						FROM manifestBlocks JOIN blocks ON blocks.refId = schemaBlockRefId
						WHERE manifestRefId = ? ORDER BY position`,
					)
					.all(manifestId),
			});

			attempt({ doing: `${moduleName}: reading manifest ${manifestId}`, work: readManifest }, (err, found) => {
				if (err) {
					callback(err);
					return;
				}
				if (!found.manifest) {
					callback(`${moduleName}: there is no manifest ${manifestId}`);
					return;
				}
				const manifest = { ...withoutNulls(found.manifest), memberList: found.memberRowList.map(addBlockFacts) };
				const doing = `${moduleName}: reading manifest ${manifestId}`;
				requireValid({ doing, questionList: [() => askValidator({ manifest })] }, (faultErr) =>
					callback(faultErr, faultErr ? undefined : manifest),
				);
			});
		};

		const getManifestList = (request, callback) => {
			const readRows = () =>
				database
					.prepare(
						`SELECT ${manifestColumnText},
							(SELECT count(*) FROM manifestBlocks WHERE manifestRefId = manifests.refId) AS blockCount
						FROM manifests ORDER BY createdAt DESC, rowid DESC`,
					)
					.all();

			attempt({ doing: `${moduleName}: reading the list of manifests`, work: readRows }, (err, rowList) => {
				callback(err, err ? undefined : rowList.map(withoutNulls));
			});
		};

		// --------------------------------------------------
		// THE SENTENCE A BLOCK WAS FIRST LISTED WITH
		// One for each block that some manifest lists, from the oldest of those manifests.

		const findFirstMembers = ({ schemaBlockRefIdList }, callback) => {
			const readRows = () => {
				const statement = database.prepare(
					`SELECT schemaBlockRefId, manifestBlocks.description, producedByRecipeName
					FROM manifestBlocks JOIN manifests ON manifests.refId = manifestRefId
					WHERE schemaBlockRefId = ? ORDER BY manifests.createdAt, manifests.rowid LIMIT 1`,
				);
				return schemaBlockRefIdList
					.map((schemaBlockRefId) => statement.get(schemaBlockRefId))
					.filter(Boolean)
					.map(withoutNulls);
			};

			attempt({ doing: `${moduleName}: looking for the first manifest of each block`, work: readRows }, callback);
		};

		// --------------------------------------------------
		// DELETE, UNLESS SOMETHING DEPENDS ON IT

		const deleteManifest = ({ manifestId }, callback) => {
			const deleteBoth = () => {
				const laterList = database
					.prepare('SELECT refId FROM manifests WHERE basedOnManifestRefId = ?')
					.pluck()
					.all(manifestId);
				if (laterList.length > 0) {
					return { refusal: `other manifests started from it: ${laterList.join(', ')}` };
				}
				database.prepare('DELETE FROM manifestBlocks WHERE manifestRefId = ?').run(manifestId);
				const { changes } = database.prepare('DELETE FROM manifests WHERE refId = ?').run(manifestId);
				return changes === 0 ? { refusal: 'there is no such manifest' } : { deleted: true };
			};

			const doing = `${moduleName}: deleting manifest ${manifestId}`;
			isManifestPublished({ manifestId }, (err, answer) => {
				if (err) {
					callback(err);
					return;
				}
				if (answer.published) {
					callback(`${doing}: it is published, so it can't be deleted`);
					return;
				}
				attemptTransaction({ database, doing, work: deleteBoth }, callback);
			});
		};

		// --------------------------------------------------
		// THE ROW AS IT IS STORED, AND ITS ANCESTORS'
		// What publishing copies: the columns under their stored names, a null kept as null. The ancestors are
		// the chain of basedOnManifestRefId, nearest first, ending where the store's ends; a loop is refused.

		const recordColumnText = 'refId, name, description, recipeName, recipeHash, recipeFileName, basedOnManifestRefId, createdAt';

		const getManifestRecord = ({ manifestId }, callback) => {
			const readChain = () => {
				const statement = database.prepare(`SELECT ${recordColumnText} FROM manifests WHERE refId = ?`);
				const manifestRecord = statement.get(manifestId);
				if (!manifestRecord) {
					return { refusal: `there is no manifest ${manifestId}` };
				}
				const ancestorRecordList = [];
				const seenIdList = [manifestId];
				let parentId = manifestRecord.basedOnManifestRefId;
				while (parentId) {
					if (seenIdList.includes(parentId)) {
						return { refusal: `the manifests it is based on go round in a loop at ${parentId}` };
					}
					seenIdList.push(parentId);
					const parentRecord = statement.get(parentId);
					if (!parentRecord) {
						break;
					}
					ancestorRecordList.push(parentRecord);
					parentId = parentRecord.basedOnManifestRefId;
				}
				return { manifestRecord, ancestorRecordList };
			};

			const doing = `${moduleName}: reading the record of manifest ${manifestId}`;
			attempt({ doing, work: readChain }, (err, found) => {
				if (err || found.refusal) {
					callback(err || `${doing}: ${found.refusal}`);
					return;
				}
				callback('', found);
			});
		};

		return { saveManifest, getManifest, getManifestRecord, getManifestList, findFirstMembers, deleteManifest };
	};

module.exports = moduleFunction({ moduleName });
