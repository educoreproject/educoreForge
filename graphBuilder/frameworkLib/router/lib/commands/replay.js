'use strict';

// Makes a graph from a saved manifest.

const { findManifestId } = require('../findWholeIds');
const { checkDocker, replayManifest } = require('../makeGraph');

const moduleFunction =
	({ stores, toolByName }) =>
	(command, callback) => {
		findManifestId({ stores, shortId: command.manifestId }, (err, manifestId) => {
			if (err) {
				callback(err);
				return;
			}
			const { replay } = toolByName;
			checkDocker({ replay, graphIsWanted: true }, (dockerErr) => {
				if (dockerErr) {
					callback(dockerErr);
					return;
				}
				replayManifest({ replay, manifestId }, callback);
			});
		});
	};

module.exports = moduleFunction;
