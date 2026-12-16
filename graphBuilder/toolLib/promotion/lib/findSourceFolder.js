'use strict';

const fs = require('fs');
const path = require('path');

const programFolder = path.join(__dirname, '..', '..', '..');

// The folder of the publisher's files that a standard, or a layer, was made from. '' when there is none.
const findSourceFolder = ({ settings, pluginName, snapshotKey }) =>
	[programFolder, ...settings.plugins.extraPluginFolderList]
		.map((folder) => path.join(folder, 'standardLib', pluginName, 'sourceFiles', String(snapshotKey)))
		.find((folderPath) => fs.existsSync(folderPath)) || '';

module.exports = { findSourceFolder };
