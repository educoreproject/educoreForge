'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scd2022SourceProfiles.js — copied from forges/scd/lib/scdSourceProfiles.js unchanged but for this line (odite P1c ruling R1 b: the 2022 bundle has its own reader, so forges/scd stays byte-for-byte unmoved). The source profile of ONE snapshot, keyed by the snapshot directory's name (odite P1, AMENDMENT 1 item 1;
// critique F4). The profile is data about a snapshot (its captions, headers and errata), so each snapshot has its own:
// lib/sourceProfile/<snapshotKey>.json. Snapshot 01 and a future 02 therefore forge side by side, and retiring an erratum for 02
// never touches 01. The profile lives beside the code, not inside the snapshot, because a snapshot holds only upstream bytes.

const fs = require('fs');
const path = require('path');

const PROFILE_DIR_PATH = path.join(__dirname, 'sourceProfile');
const SNAPSHOT_PARENT_DIR_NAME = 'standardSourceData';

// sourceProfileFor — { sourceProfile, snapshotKey } | { refusalText }, from the snapshot directory that holds the source
const sourceProfileFor = ({ snapshotDirPath }) => {
	if (path.basename(path.dirname(snapshotDirPath)) !== SNAPSHOT_PARENT_DIR_NAME) {
		return { refusalText: `${moduleName} REFUSED: '${snapshotDirPath}' is not a snapshot directory under ${SNAPSHOT_PARENT_DIR_NAME}/, so no source profile can be chosen for it` };
	}
	return sourceProfileForKey({ snapshotKey: path.basename(snapshotDirPath) });
};

// sourceProfileForKey — { sourceProfile, snapshotKey } | { refusalText }, from a snapshot key (the graph's root carries it)
const sourceProfileForKey = ({ snapshotKey }) => {
	if (typeof snapshotKey !== 'string' || !/^[A-Za-z0-9_-]+$/.test(snapshotKey)) {
		return { refusalText: `${moduleName} REFUSED: snapshot key ${JSON.stringify(snapshotKey)} cannot name a source profile` };
	}
	const profilePath = path.join(PROFILE_DIR_PATH, `${snapshotKey}.json`);
	if (!fs.existsSync(profilePath)) {
		return { refusalText: `${moduleName} REFUSED: snapshot '${snapshotKey}' has no source profile (${profilePath}); a new snapshot needs its own profile, measured against its own source` };
	}
	let sourceProfile;
	let parseFault = '';
	// the single-site boundary dispensation for JSON.parse: a malformed profile is a refusal by name, never control flow
	try {
		sourceProfile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
	} catch (parseError) {
		parseFault = parseError.message;
	}
	if (parseFault !== '') {
		return { refusalText: `${moduleName} REFUSED: '${profilePath}' is not JSON (${parseFault})` };
	}
	return { sourceProfile, snapshotKey };
};

module.exports = { sourceProfileFor, sourceProfileForKey, moduleName };
