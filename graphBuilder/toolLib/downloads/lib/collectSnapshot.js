'use strict';

// Every file of one snapshot folder, ready for a zip, each sorted into one of three kinds by the rules:
//
//     collectSnapshot({ snapshotPath, zipPathPrefix, rules }, callback)
//       ->  callback(err, { zipEntryList, verifiedPathList, companionPathList, excludedPathList, sumsFileSha256 })
//
//   verified   listed in SHA256SUMS, and checked against its sum by frameworkLib/checkSnapshot
//   companion  named in snapshotCompanionFileNameList (provenance, the sums file, a licence): shipped, not summed
//   excluded   under a path in snapshotExcludedPathList: left out, with its reason
//
// Any other file refuses the snapshot by name. checkSnapshot only warns of a file nobody listed; a download must not ship
// one, and must not drop one quietly either.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const checkSnapshot = require('../../../frameworkLib/checkSnapshot');
const { runAtMost } = require('../../../frameworkLib/runAtMost');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 4;
const checksumFileName = 'SHA256SUMS';

const listFiles = (snapshotPath, callback) => {
	fs.readdir(snapshotPath, { recursive: true, withFileTypes: true }, (readError, entryList = []) => {
		const relativePathList = entryList
			.filter((entry) => entry.isFile())
			.map((entry) => path.relative(snapshotPath, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
			.sort();
		callback(readError ? `${moduleName}: ${readError.message}` : '', relativePathList);
	});
};

const sortFiles = ({ relativePathList, verifiedFileList, rules }) => {
	const verifiedPathSet = new Set(verifiedFileList);
	const exclusionOf = (relativePath) =>
		rules.snapshotExcludedPathList.find(
			({ relativePath: excludedPath }) => relativePath === excludedPath || relativePath.startsWith(`${excludedPath}/`)
		);
	const sorted = { verifiedPathList: [], companionPathList: [], excludedPathList: [], strayPathList: [] };
	relativePathList.forEach((relativePath) => {
		const exclusion = exclusionOf(relativePath);
		if (verifiedPathSet.has(relativePath)) {
			sorted.verifiedPathList.push(relativePath);
		} else if (exclusion) {
			sorted.excludedPathList.push({ relativePath, reasonText: exclusion.reasonText });
		} else if (rules.snapshotCompanionFileNameList.includes(path.posix.basename(relativePath))) {
			sorted.companionPathList.push(relativePath);
		} else {
			sorted.strayPathList.push(relativePath);
		}
	});
	sorted.missingPathList = verifiedFileList.filter((relativePath) => !sorted.verifiedPathList.includes(relativePath));
	return sorted;
};

const collectSnapshot = ({ snapshotPath, zipPathPrefix, rules }, callback) => {
	checkSnapshot({ standardFacts: {}, snapshotPath }, (err, { verifiedFileList } = {}) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		listFiles(snapshotPath, (err, relativePathList) => {
			if (err) {
				callback(err);
				return;
			}
			const { strayPathList, missingPathList, ...sorted } = sortFiles({ relativePathList, verifiedFileList, rules });
			const faultList = [
				...strayPathList.map((relativePath) => `${relativePath} is neither in SHA256SUMS nor a companion nor left out by the rules`),
				...missingPathList.map((relativePath) => `${relativePath} is checked but was not found on the walk`),
			];
			if (faultList.length) {
				callback(`${moduleName}: ${snapshotPath}: ${faultList.join('; ')}`);
				return;
			}
			const shippedPathList = [...sorted.verifiedPathList, ...sorted.companionPathList];
			const readEntry = (relativePath, entryCallback) => {
				fs.readFile(path.join(snapshotPath, relativePath), (readError, contentBuffer) => {
					entryCallback(readError ? `${moduleName}: ${readError.message}` : '', { entryPath: `${zipPathPrefix}/${relativePath}`, contentBuffer });
				});
			};
			runAtMost({ limit: openFileLimit, itemList: shippedPathList, worker: readEntry }, (err, zipEntryList) => {
				if (err) {
					callback(err);
					return;
				}
				const sumsEntry = zipEntryList.find(({ entryPath }) => entryPath === `${zipPathPrefix}/${checksumFileName}`);
				const sumsFileSha256 = crypto.createHash('sha256').update(sumsEntry.contentBuffer).digest('hex');
				callback('', { zipEntryList, ...sorted, sumsFileSha256 });
			});
		});
	});
};

module.exports = { collectSnapshot };
