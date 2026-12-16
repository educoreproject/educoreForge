'use strict';

// Shows what there is: one manifest, or every block, manifest and graph.

const { findManifestId } = require('../findWholeIds');

const moduleFunction = ({ stores, toolByName }) => {
	const { manifestEditor, replay } = toolByName;

	const showOne = ({ shortId }, callback) => {
		findManifestId({ stores, shortId }, (err, manifestId) => {
			if (err) {
				callback(err);
				return;
			}
			manifestEditor.run({ actionName: 'showManifest', manifestId }, callback);
		});
	};

	const showAll = (callback) => {
		manifestEditor.run({ actionName: 'list' }, (err, stored) => {
			if (err) {
				callback(err);
				return;
			}
			replay.run({ actionName: 'listGraphs' }, (graphErr, { graphList } = {}) =>
				// what is stored can be shown without Docker
				callback('', { ...stored, graphList: graphErr ? `Docker can't be reached: ${graphErr}` : graphList }),
			);
		});
	};

	return ({ manifestId }, callback) => {
		if (manifestId !== undefined) {
			showOne({ shortId: manifestId }, callback);
			return;
		}
		showAll(callback);
	};
};

module.exports = moduleFunction;
