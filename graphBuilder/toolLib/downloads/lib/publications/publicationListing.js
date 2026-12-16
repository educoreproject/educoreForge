'use strict';

// The listing of the published mapping-layer and hub card files, publicationDownloads.json, which the website's downloads
// page reads. Ported from the old publicationIndex.js; no store, no clock.
//
//     publicationListingOf({ graphName, publicLabel, manifestId, generatedAt, fileFactList, layerVersionList, hubFileList })
//       ->  { listing } or { error }
//
// fileFactList: [{ relativePath, byteSize, sha256 }]. Each file is classified by the first pattern of
// publicationFileKindList it matches; a file of no kind is refused (nothing is listed the page cannot explain), and so is a
// layer version or hub release the rendering did not make.

const rules = require('./layerSetRules.json');

const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const fileKindList = rules.publicationFileKindList.map((fileKind) => ({ ...fileKind, pattern: new RegExp(fileKind.relativePathPattern) }));

const publicationListingOf = ({ graphName, publicLabel, manifestId, generatedAt, fileFactList, layerVersionList, hubFileList }) => {
	const absentList = Object.entries({ graphName, publicLabel, manifestId, generatedAt }).filter(([, value]) => typeof value !== 'string' || value === '').map(([name]) => name);
	if (absentList.length) {
		return { error: `the listing needs ${absentList.join(', ')}` };
	}
	const layerVersionByName = new Map(layerVersionList.map((layerVersion) => [`${layerVersion.layerKey}/${layerVersion.versionTag}`, layerVersion]));
	const layerTitleByLayerKey = new Map(layerVersionList.map(({ layerKey, layerTitle }) => [layerKey, layerTitle]));
	const hubFileByRelease = new Map(hubFileList.map((hubFile) => [`${hubFile.hubSegment}/${hubFile.hubReleaseSegment}`, hubFile]));
	const entryList = [];
	for (const fileFact of [...fileFactList].sort((a, b) => byCodePoint(a.relativePath, b.relativePath))) {
		const fileKind = fileKindList.find(({ pattern }) => pattern.test(fileFact.relativePath));
		if (!fileKind) {
			return { error: `the file ${fileFact.relativePath} is of no kind in publicationFileKindList` };
		}
		const groupByName = fileKind.pattern.exec(fileFact.relativePath).groups || {};
		const entry = {
			downloadId: fileFact.relativePath,
			kind: fileKind.kind,
			format: fileKind.format,
			relativePath: fileFact.relativePath,
			byteSize: fileFact.byteSize,
			sha256: fileFact.sha256,
			layerKey: groupByName.layerKey || null,
			versionTag: groupByName.versionTag || null,
			standardKey: groupByName.standardKey || null,
			hubSegment: groupByName.hubSegment || null,
			hubReleaseSegment: groupByName.hubReleaseSegment || null,
		};
		if (entry.layerKey !== null) {
			const layerVersion = entry.versionTag === null ? null : layerVersionByName.get(`${entry.layerKey}/${entry.versionTag}`);
			if (!layerTitleByLayerKey.has(entry.layerKey) || (entry.versionTag !== null && !layerVersion)) {
				return { error: `the file ${fileFact.relativePath} names the layer ${entry.layerKey}${entry.versionTag === null ? '' : `/${entry.versionTag}`}, which was not rendered` };
			}
			entry.layerTitle = layerTitleByLayerKey.get(entry.layerKey);
			entry.registrationStatus = layerVersion ? layerVersion.registrationStatus : null;
		}
		if (entry.hubSegment !== null) {
			const hubFile = hubFileByRelease.get(`${entry.hubSegment}/${entry.hubReleaseSegment}`);
			if (!hubFile) {
				return { error: `the file ${fileFact.relativePath} names the hub release ${entry.hubSegment}/${entry.hubReleaseSegment}, which was not rendered` };
			}
			entry.hubName = hubFile.hubName;
			entry.hubVersion = hubFile.hubVersion;
			entry.cardCount = hubFile.cardCount;
		}
		entryList.push(entry);
	}
	return { listing: { manifestFormat: rules.listingFormat, graphName, publicLabel, manifestRefId: manifestId, generatedAt, entryList } };
};

module.exports = { publicationListingOf, listingFileName: rules.listingFileName };
