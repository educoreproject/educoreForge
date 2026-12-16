'use strict';

// Makes a manifest from chosen blocks. Lists, shows and deletes manifests.

const { makeManifest } = require('./lib/makeManifest');
const { list, showManifest, deleteManifest } = require('./lib/listStore');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ stores }) => {
		const actionByName = {
			makeManifest: makeManifest({ stores }),
			list: list({ stores }),
			showManifest: showManifest({ stores }),
			deleteManifest: deleteManifest({ stores }),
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
