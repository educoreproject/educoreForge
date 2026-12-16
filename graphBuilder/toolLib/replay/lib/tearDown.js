'use strict';

// Removes a graph with its data. Whether it may go is asked before, by the router.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const tearDown = ({ graphAccess }) => ({ graphName }, callback) => {
	graphAccess.removeGraph({ graphName }, (err) => {
		callback(err && `${moduleName}: ${err}`, err ? undefined : { graphName, removed: true });
	});
};

module.exports = { tearDown };
