'use strict';

// Makes the download files of a promoted graph, from what promotion left in its result folder.

const moduleFunction =
	({ toolByName }) =>
	({ graphName }, callback) => {
		toolByName.downloads.run({ actionName: 'makeDownloads', graphName }, callback);
	};

module.exports = moduleFunction;
