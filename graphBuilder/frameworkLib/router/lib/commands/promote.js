'use strict';

// Promotes a graph, and says which of its blocks have a newer one in the store.

const moduleFunction =
	({ toolByName }) =>
	({ graphName, newGraphName, replacesGraphName, leftOutList }, callback) => {
		const request = { actionName: 'promote', graphName, newGraphName, replacesGraphName, leftOutList };
		toolByName.promotion.run(request, (err, promoted) => {
			if (err) {
				callback(err);
				return;
			}
			const { manifestId } = promoted;
			toolByName.manifestEditor.run({ actionName: 'showManifest', manifestId }, (showErr, shown) => {
				// the graph has its name by now, so this can no longer fail the run
				callback('', { ...promoted, newerBlockList: showErr ? `not known: ${showErr}` : shown.newerBlockList });
			});
		});
	};

module.exports = moduleFunction;
