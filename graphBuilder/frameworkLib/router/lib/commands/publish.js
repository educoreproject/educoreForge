'use strict';

// Publishes a manifest into the address file the website reads.

const { findManifestId } = require('../findWholeIds');

const moduleFunction =
	({ stores, toolByName }) =>
	({ manifestId: shortId, publicLabel, registrationStatus, note }, callback) => {
		findManifestId({ stores, shortId }, (err, manifestId) => {
			if (err) {
				callback(err);
				return;
			}
			const request = { actionName: 'publishManifest', manifestId, publicLabel, registrationStatus, note };
			toolByName.publishing.run(request, callback);
		});
	};

module.exports = moduleFunction;
