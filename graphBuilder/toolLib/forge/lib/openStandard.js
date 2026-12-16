'use strict';

const fs = require('fs');
const path = require('path');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const programFolder = path.join(__dirname, '..', '..', '..');

// The facts of the standard, and the folder of the release it is made from.
const moduleFunction =
	({ moduleName } = {}) =>
	({ callPlugin, settings }) =>
	({ standardKey }, callback) => {
		const findSnapshot = ({ snapshotKey }) =>
			[programFolder, ...settings.plugins.extraPluginFolderList]
				.map((folder) => path.join(folder, 'standardLib', standardKey, 'sourceFiles', snapshotKey))
				.find((folderPath) => fs.existsSync(folderPath));

		const localCallback = (err, standardFacts) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			const snapshotKey = standardFacts.defaultSnapshot;
			const snapshotPath = findSnapshot({ snapshotKey });
			if (!snapshotPath) {
				callback(`${moduleName}: ${standardKey} has no folder sourceFiles/${snapshotKey}`);
				return;
			}
			callback('', { standardFacts, snapshotKey, snapshotPath });
		};
		callPlugin({ pluginKind: 'forge', pluginName: standardKey, methodName: 'describeStandard', request: {} }, localCallback);
	};

module.exports = moduleFunction({ moduleName });
