'use strict';

// Gives a published manifest a new status.

const { findManifestId } = require('../findWholeIds');

const moduleFunction =
	({ stores, toolByName }) =>
	({ manifestId: shortId, registrationStatus, note, dryRun }, callback) => {
		findManifestId({ stores, shortId }, (err, manifestId) => {
			if (err) {
				callback(err);
				return;
			}
			toolByName.publishing.run({ actionName: 'appendStatus', manifestId, registrationStatus, note, dryRun }, callback);
		});
	};

module.exports = moduleFunction;
