'use strict';

// Makes graphs from saved manifests, lists them, and tears them down.

const { replayManifest } = require('./lib/replayManifest');
const { tearDown } = require('./lib/tearDown');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ stores, callPlugin, graphAccess, settings }) => {
		const actionByName = {
			replay: replayManifest({ stores, callPlugin, graphAccess, settings }),
			tearDown: tearDown({ graphAccess }),
			listGraphs: graphAccess.listGraphs,
		};

		const run = ({ actionName, ...request }, callback) => {
			actionByName[actionName](request, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				callback('', result);
			});
		};

		return { run };
	};

module.exports = moduleFunction({ moduleName });
