'use strict';

// Deletes a manifest. Its blocks stay.

const { findManifestId } = require('../findWholeIds');

const moduleFunction =
	({ stores, toolByName }) =>
	(command, callback) => {
		findManifestId({ stores, shortId: command.manifestId }, (err, manifestId) => {
			if (err) {
				callback(err);
				return;
			}
			toolByName.manifestEditor.run({ actionName: 'deleteManifest', manifestId }, callback);
		});
	};

module.exports = moduleFunction;
