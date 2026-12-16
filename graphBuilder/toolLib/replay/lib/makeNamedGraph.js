'use strict';

// Makes an empty graph named after its manifest. A name that is in use gets a number.

const graphNameFor = ({ manifestName, tryNumber }) => {
	const plainName = `DEV_${manifestName.replace(/[^A-Za-z0-9_]/g, '_')}`;
	return tryNumber === 1 ? plainName : `${plainName}_${tryNumber}`;
};

const makeNamedGraph = ({ graphAccess, manifest, tryNumber = 1 }, callback) => {
	const { manifestId, name } = manifest;
	const graphName = graphNameFor({ manifestName: name, tryNumber });

	graphAccess.createGraph({ graphName, manifestId }, (err, graphHandle) => {
		if (err === 'nameInUse') {
			makeNamedGraph({ graphAccess, manifest, tryNumber: tryNumber + 1 }, callback);
			return;
		}
		callback(err, graphHandle);
	});
};

module.exports = { makeNamedGraph, graphNameFor };
