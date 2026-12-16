'use strict';

// The files a person downloads from the website: two zips for each standard of a promoted graph, and downloads.json. It
// opens no graph and no store; it reads promotion's result folder and the publishers' snapshots, and writes one new folder.
// The licence rules are data, in lib/downloadRules.json, and each run prints that file's sha256.

const path = require('path');

const { makeDownloads } = require('./lib/makeDownloads');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const rulesFilePath = path.join(__dirname, 'lib', 'downloadRules.json');

const moduleFunction =
	({ moduleName } = {}) =>
	({ settings }) => {
		const actionByName = {
			makeDownloads: ({ graphName }, callback) => makeDownloads({ settings, rulesFilePath, graphName }, callback),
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
