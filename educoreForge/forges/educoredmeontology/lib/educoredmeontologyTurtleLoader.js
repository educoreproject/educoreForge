'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// educoredmeontologyTurtleLoader.js — the source loaders of the EDUcoreDmeOntology forge (educoreOntologyForge Phase 3).
//   loadSnapshot       reads the profile's two files from the snapshot directory through the shared reader (lib/turtle-reader, never a
//                      copy), merges their @prefix declarations (one prefix, one IRI, or refused), reads the version
//                      (educoredmeontologyVersion.js) and refuses a snapshot whose version another snapshot states with another text.
//                      callback(errString, { fileReadingList, iriByPrefix, version, versionInfo })
//   loadAddressScheme  reads lib/edc-uri/uriScheme.json at run time (read, never edited) for the naming rule's reserved first segments.
//                      callback(errString, { reservedFirstSegmentList })
// Both refuse by name, through the callback.

const fs = require('fs');
const path = require('path');
const turtleReader = require(path.join(__dirname, '..', '..', '..', 'lib', 'turtle-reader', 'turtle-reader'));
const educoredmeontologyVersion = require('./educoredmeontologyVersion');
const educoredmeontologyIdentity = require('./educoredmeontologyIdentity');

const ADDRESS_SCHEME_PATH = path.join(__dirname, '..', '..', '..', 'lib', 'edc-uri', 'uriScheme.json');

// readSnapshotFilesWith — one snapshot directory's files, read: { fileReadingList, iriByPrefix } | { problemText }
const readSnapshotFilesWith = ({ sourceProfile }) => ({ snapshotDirPath }) => {
	const fileReadingList = [];
	const iriByPrefix = {};
	for (let fileIndex = 0; fileIndex < sourceProfile.sourceFileNameList.length; fileIndex++) {
		const sourceFileName = sourceProfile.sourceFileNameList[fileIndex];
		const filePath = path.join(snapshotDirPath, sourceFileName);
		if (!fs.existsSync(filePath)) {
			return { problemText: `'${filePath}' is absent; the snapshot holds ${sourceProfile.sourceFileNameList.join(' and ')}` };
		}
		const readResult = turtleReader.readTurtleText({ turtleText: fs.readFileSync(filePath, 'utf8'), sourceFileName });
		if (readResult.refusalText !== undefined) {
			return { problemText: `the shared Turtle reader refused [${readResult.refusedConstructName}]: ${readResult.refusalText}` };
		}
		const conflictingPrefixName = Object.keys(readResult.iriByPrefix).find((prefixName) => iriByPrefix[prefixName] !== undefined && iriByPrefix[prefixName] !== readResult.iriByPrefix[prefixName]);
		if (conflictingPrefixName !== undefined) {
			return { problemText: `prefix '${conflictingPrefixName}:' is <${iriByPrefix[conflictingPrefixName]}> in one file and <${readResult.iriByPrefix[conflictingPrefixName]}> in ${sourceFileName}: one CURIE would name two terms` };
		}
		Object.assign(iriByPrefix, readResult.iriByPrefix);
		fileReadingList.push({ sourceFileName, tripleList: readResult.tripleList });
	}
	return { fileReadingList, iriByPrefix };
};

const loadSnapshotWith = ({ sourceProfile }) => ({ sourcePath }, callback) => {
	if (typeof sourcePath !== 'string' || !fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isDirectory()) {
		callback(`${moduleName} REFUSED: sourcePath ${JSON.stringify(sourcePath)} is not a snapshot directory; this forge reads the snapshot directory (no sourceFile in parserDescriptor.ini)`);
		return;
	}
	const readSnapshotFiles = readSnapshotFilesWith({ sourceProfile });
	const reading = readSnapshotFiles({ snapshotDirPath: sourcePath });
	if (reading.problemText !== undefined) {
		callback(`${moduleName} REFUSED: ${reading.problemText}`);
		return;
	}
	const versionReading = educoredmeontologyVersion.snapshotVersionOf({ fileReadingList: reading.fileReadingList, sourceProfile });
	if (versionReading.problemText !== undefined) {
		callback(`${moduleName} REFUSED: ${versionReading.problemText}`);
		return;
	}
	const collisionProblem = educoredmeontologyVersion.snapshotCollisionProblemOf({ snapshotDirPath: sourcePath, version: versionReading.version, sourceProfile, readSnapshotFiles });
	if (collisionProblem !== '') {
		callback(`${moduleName} REFUSED: ${collisionProblem}`);
		return;
	}
	callback('', { fileReadingList: reading.fileReadingList, iriByPrefix: reading.iriByPrefix, version: versionReading.version, versionInfo: versionReading.versionInfo });
};

const loadAddressScheme = (loaderArgs, callback) => {
	const addressSchemePath = ADDRESS_SCHEME_PATH;
	if (!fs.existsSync(addressSchemePath)) {
		callback(`${moduleName} REFUSED: the address scheme '${addressSchemePath}' is absent; the naming rule reads its first segments`);
		return;
	}
	const reserved = educoredmeontologyIdentity.reservedFirstSegmentListOf({ uriScheme: JSON.parse(fs.readFileSync(addressSchemePath, 'utf8')) });
	if (reserved.problemText !== undefined) {
		callback(`${moduleName} REFUSED: ${reserved.problemText}`);
		return;
	}
	callback('', { reservedFirstSegmentList: reserved.reservedFirstSegmentList });
};

module.exports = { loadSnapshotWith, loadAddressScheme, readSnapshotFilesWith, ADDRESS_SCHEME_PATH, moduleName };
