'use strict';

// Removes a graph, if promotion says that its name may go.

const moduleFunction =
	({ toolByName }) =>
	({ graphName }, callback) => {
		toolByName.promotion.run({ actionName: 'mayTearDown', graphName }, (err, { allowed, reason } = {}) => {
			if (err || !allowed) {
				callback(err || `${graphName} may not be removed: ${reason}`);
				return;
			}
			toolByName.replay.run({ actionName: 'tearDown', graphName }, callback);
		});
	};

module.exports = moduleFunction;
