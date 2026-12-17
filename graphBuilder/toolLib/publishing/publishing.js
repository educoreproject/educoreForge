'use strict';

// Publishes a stored manifest into the address file the educore website reads, and changes a published
// manifest's status. It opens no graph. What is published is never changed or taken back.

const { publishManifest } = require('./lib/publishManifest');
const { appendStatus } = require('./lib/appendStatus');
const { publishLayer } = require('./lib/publishLayer');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ stores, settings }) => {
		const addressFilePath = settings.stores.publishedAddressFilePath;
		const actionByName = {
			publishManifest: publishManifest({ stores, addressFilePath }),
			appendStatus: appendStatus({ addressFilePath }),
			publishLayer: publishLayer({ addressFilePath, sssomProgram: settings.sssom && settings.sssom.sssomProgram }),
		};

		const run = ({ actionName, ...request }, callback) => {
			const action = actionByName[actionName];
			if (!action) {
				callback(`${moduleName}: there is no action ${actionName}; there are ${Object.keys(actionByName).join(', ')}`);
				return;
			}
			action(request, (err, result) => callback(err && `${moduleName}: ${err}`, err ? undefined : result));
		};

		return { run };
	};

module.exports = moduleFunction({ moduleName });
