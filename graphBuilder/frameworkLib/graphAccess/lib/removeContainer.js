'use strict';

// The one place that removes a container, with its data. It takes only a whole container ID, which can never
// mean another container. A name can.

const { runDocker } = require('./runDocker');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const removeContainer = ({ containerId }, callback) => {
	if (!/^[0-9a-f]{64}$/.test(containerId)) {
		callback(`${moduleName}: ${containerId} is not a container's ID`);
		return;
	}
	// without --volumes its data would stay on the disk with no owner
	runDocker({ argumentList: ['rm', '--force', '--volumes', containerId] }, (err) => callback(err));
};

module.exports = { removeContainer };
