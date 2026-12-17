'use strict';

// Reads the mapping layers out of the record of published addresses: every layer, its versions in the order they were
// published, and the status changes made to them later. The file belongs to the publishing commands. It is opened for
// reading only, and only while it is read.
//
//     readLayerRegistry({}, callback)                          ->  callback(err, { layerList })
//     readManifestPublication({ manifestId }, callback)        ->  callback(err, { publicLabel })   publicLabel null when unpublished
//
// layerList: [{ layerKey, layerKind, displayName, standardList, hubList, versionList, statusChangeList }], in the order
// each layer first appears. A version: { versionTag, contentId, contentIdBasis, publishedAt, authorAgentIri,
// copiedFromLayerVersion, memberBlockList, wholeSetBlock, registrationStatus (its status at publication) }.

const Database = require('better-sqlite3');
const { attempt } = require('../attempt');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const versionQueryText = `SELECT layerVersions.rowid AS publishedOrder, layerKey, versionTag, contentId, layerKind, displayName,
	standardListJson, hubListJson, authorAgentIri, publishedAt, contentIdBasis, memberListJson, wholeSetBlockJson, copiedFromLayerVersion
	FROM layerVersions ORDER BY layerVersions.rowid`;
const statusQueryText = `SELECT rowId, layerKey, versionTag, statusChangeKind, registrationStatus, supersededByVersionTag, changedAt
	FROM layerStatusChanges ORDER BY rowId`;

const readRows = ({ publishedAddressFilePath }) => () => {
	const database = new Database(publishedAddressFilePath, { readonly: true, fileMustExist: true });
	try {
		return { versionRowList: database.prepare(versionQueryText).all(), statusRowList: database.prepare(statusQueryText).all() };
	} finally {
		database.close();
	}
};

const layerListOf = ({ versionRowList, statusRowList }) => {
	const layerByKey = new Map();
	for (const row of versionRowList) {
		const publicationRow = statusRowList.find(({ layerKey, versionTag, statusChangeKind }) => layerKey === row.layerKey && versionTag === row.versionTag && statusChangeKind === 'atPublication');
		if (!publicationRow) {
			return { error: `${moduleName}: the layer version ${row.layerKey}/${row.versionTag} has no status at publication` };
		}
		if (!layerByKey.has(row.layerKey)) {
			layerByKey.set(row.layerKey, {
				layerKey: row.layerKey,
				layerKind: row.layerKind,
				displayName: row.displayName,
				standardList: JSON.parse(row.standardListJson),
				hubList: JSON.parse(row.hubListJson),
				versionList: [],
				statusChangeList: statusRowList
					.filter(({ layerKey, statusChangeKind }) => layerKey === row.layerKey && statusChangeKind === 'appended')
					.map(({ versionTag, registrationStatus, supersededByVersionTag, changedAt }) => ({ versionTag, registrationStatus, supersededByVersionTag, changedAt })),
			});
		}
		layerByKey.get(row.layerKey).versionList.push({
			versionTag: row.versionTag,
			contentId: row.contentId,
			contentIdBasis: row.contentIdBasis,
			publishedAt: row.publishedAt,
			authorAgentIri: row.authorAgentIri,
			copiedFromLayerVersion: row.copiedFromLayerVersion,
			memberBlockList: JSON.parse(row.memberListJson),
			wholeSetBlock: row.wholeSetBlockJson === null ? null : JSON.parse(row.wholeSetBlockJson),
			registrationStatus: publicationRow.registrationStatus,
		});
	}
	return { layerList: [...layerByKey.values()] };
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ publishedAddressFilePath }) => {
		const readLayerRegistry = (request, callback) => {
			if (!publishedAddressFilePath) {
				callback(`${moduleName}: no path was given for the file of published addresses`);
				return;
			}
			// The parse of each stored list is inside the attempt, so a malformed row is an error, not a throw.
			const work = () => layerListOf(readRows({ publishedAddressFilePath })());
			attempt({ doing: `${moduleName}: reading the published mapping layers`, work }, (err, made) => {
				if (err || made.error) {
					callback(err || made.error);
					return;
				}
				callback('', { layerList: made.layerList });
			});
		};

		const readManifestPublication = ({ manifestId }, callback) => {
			if (!publishedAddressFilePath) {
				callback(`${moduleName}: no path was given for the file of published addresses`);
				return;
			}
			const work = () => {
				const database = new Database(publishedAddressFilePath, { readonly: true, fileMustExist: true });
				try {
					return database.prepare('SELECT publicLabel FROM publishedManifests WHERE manifestRefId = ?').get(manifestId);
				} finally {
					database.close();
				}
			};
			attempt({ doing: `${moduleName}: reading the publication of manifest ${manifestId}`, work }, (err, row) =>
				callback(err, err ? undefined : { publicLabel: row ? row.publicLabel : null })
			);
		};

		return { readLayerRegistry, readManifestPublication };
	};

module.exports = moduleFunction({ moduleName });
