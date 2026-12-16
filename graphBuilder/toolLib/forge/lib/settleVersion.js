'use strict';

const unknownVersion = 'unknown';

const chooseVersion = ({ selfDescribedVersion, locatedVersion }) => {
	if (selfDescribedVersion) {
		return { version: selfDescribedVersion, versionSource: 'spec' };
	}
	if (locatedVersion && !locatedVersion.startsWith(unknownVersion)) {
		return { version: locatedVersion, versionSource: 'provenance-file' };
	}
	return { version: unknownVersion, versionSource: unknownVersion };
};

// The version the source states wins over the one written down when it was fetched.
const settleVersion = ({ standardFacts, snapshotKey, sourceFacts, sourceLocation }) => {
	const { selfDescribedVersion, sourceFormat, sourceFiles, sourceUrl } = sourceFacts;
	const locatedVersion = sourceLocation.publishedVersion;
	const { version, versionSource } = chooseVersion({ selfDescribedVersion, locatedVersion });

	const isRefused = version === unknownVersion && !standardFacts.unknownVersionAllowed;
	const isDisputed = Boolean(selfDescribedVersion && locatedVersion && selfDescribedVersion !== locatedVersion);

	return {
		faultList: isRefused ? [`${standardFacts.standardKey}: neither the source nor standardSourceLocation states a version`] : [],
		warningList: isDisputed
			? [`${standardFacts.standardKey}: the source says version ${selfDescribedVersion}, standardSourceLocation says ${locatedVersion}`]
			: [],
		versionFacts: { version, versionSource, publishedVersion: version, snapshotKey, sourceFormat, sourceFiles, sourceUrl },
	};
};

module.exports = { settleVersion };
