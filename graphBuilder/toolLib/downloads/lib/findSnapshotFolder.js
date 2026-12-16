'use strict';

// The folder of the publisher's files a standard, or a layer, was made from, and the way a README names it.
//
//     findSnapshotFolder({ settings, pluginName, snapshotKey })  ->  { snapshotPath, snapshotFolderText }
//
// pluginName is a standardKey, or <standardKey>/layers/<layerKey> for a layer. snapshotPath is '' when no plugin folder
// has it. Promotion finds the same folders the same way; tools don't call each other, so the three lines live here too.

const fs = require('fs');
const path = require('path');

const programFolder = path.join(__dirname, '..', '..', '..');

const findSnapshotFolder = ({ settings, pluginName, snapshotKey }) => {
	const snapshotFolderText = path.posix.join('standardLib', pluginName, 'sourceFiles', String(snapshotKey));
	const snapshotPath =
		[programFolder, ...settings.plugins.extraPluginFolderList]
			.map((folder) => path.join(folder, ...snapshotFolderText.split('/')))
			.find((folderPath) => fs.existsSync(folderPath)) || '';
	return { snapshotPath, snapshotFolderText };
};

module.exports = { findSnapshotFolder };
