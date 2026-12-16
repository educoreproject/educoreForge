'use strict';

// Has a manifest that was just saved made into a graph. If that fails, the manifest is still there,
// perhaps after hours of work, so the error says how to go on from it.

// makeGraph({ replay, manifestId }, callback) -> replay's result
const makeGraph = ({ replay, manifestId }, callback) => {
	replay.run({ actionName: 'replay', manifestId }, (err, graph) => {
		const shortId = manifestId.slice(0, 8);
		const tryAgain = `To try again: graphBuilder -replay --manifestId=${shortId}`;
		callback(err && `manifest ${shortId} is saved. Making its graph: ${err}. ${tryAgain}`, graph);
	});
};

module.exports = { makeGraph };
