'use strict';

// Has a graph made, and tells a person how to go on, whether it was made or not.

const { userName } = require('../../graphAccess/containerSettings.json');

// For a command that will need Docker later. Asked first, as the other work may take hours or cost something.
const checkDocker = ({ replay, graphIsWanted }, callback) => {
	if (!graphIsWanted) {
		callback('');
		return;
	}
	replay.run({ actionName: 'listGraphs' }, (err) =>
		callback(err && `a graph needs Docker, and Docker doesn't answer. Start it and try again. It said: ${err}`),
	);
};

const whereToSignIn = ({ graphName }) =>
	`user ${userName}. Its password is after the / in: docker inspect ${graphName} | grep NEO4J_AUTH`;

// replayManifest({ replay, manifestId }, callback) -> replay's result, and how to sign in
const replayManifest = ({ replay, manifestId }, callback) => {
	replay.run({ actionName: 'replay', manifestId }, (err, graph) =>
		callback(err, err ? undefined : { ...graph, signIn: whereToSignIn(graph) }),
	);
};

// The same for a manifest that was just saved, perhaps after hours of work. It is still there if this fails.
const makeGraph = ({ replay, manifestId }, callback) => {
	replayManifest({ replay, manifestId }, (err, graph) => {
		const shortId = manifestId.slice(0, 8);
		const tryAgain = `To try again: graphBuilder -replay --manifestId=${shortId}`;
		callback(err && `manifest ${shortId} is saved. Making its graph: ${err}. ${tryAgain}`, graph);
	});
};

module.exports = { checkDocker, replayManifest, makeGraph };
