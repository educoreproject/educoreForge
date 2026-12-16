'use strict';

// The files a person downloads from the website: two zips for each standard of a promoted graph, and downloads.json; and,
// for a published manifest, the mapping-layer sets, contexts and registries, the hub card files, and publicationDownloads.json.
// It opens no graph. It reads promotion's result folder and the publishers' snapshots, reads (never writes) the store and the
// record of published addresses for the layers and cards, and writes one new folder. The licence rules are data, in
// lib/downloadRules.json, and each run prints that file's sha256.

const path = require('path');

const { makeDownloads } = require('./lib/makeDownloads');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const rulesFilePath = path.join(__dirname, 'lib', 'downloadRules.json');

const moduleFunction =
	({ moduleName } = {}) =>
	({ settings, stores }) => {
		const actionByName = {
			makeDownloads: ({ graphName }, callback) => makeDownloads({ settings, stores, rulesFilePath, graphName }, callback),
		};

		const run = ({ actionName, ...request }, callback) => {
			if (!actionByName[actionName]) {
				callback(`${moduleName}: there is no action ${actionName}`);
				return;
			}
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
