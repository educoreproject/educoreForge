'use strict';

// Makes a graph from a saved manifest.

const { findManifestId } = require('../findWholeIds');

const moduleFunction =
	({ stores, toolByName }) =>
	(command, callback) => {
		findManifestId({ stores, shortId: command.manifestId }, (err, manifestId) => {
			if (err) {
				callback(err);
				return;
			}
			toolByName.replay.run({ actionName: 'replay', manifestId }, callback);
		});
	};

module.exports = moduleFunction;
