'use strict';

// Which plugins there are. A plugin is a folder with the right file in it, so none is ever listed.

const fs = require('fs');
const path = require('path');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

//START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginFolderList }) => {
		const namesOfFolders = (folder) =>
			fs.existsSync(folder)
				? fs
						.readdirSync(folder, { withFileTypes: true })
						.filter((entry) => entry.isDirectory())
						.map(({ name }) => name)
				: [];

		// A plugin with an inner folder, as a standard has for its layers, is followed by those inside.
		const findIn = ({ libraryFolder, fileName, innerFolderName }) =>
			namesOfFolders(libraryFolder)
				.flatMap((name) => [
					name,
					...(innerFolderName
						? namesOfFolders(path.join(libraryFolder, name, innerFolderName)).map(
								(innerName) => `${name}/${innerFolderName}/${innerName}`,
							)
						: []),
				])
				.map((pluginName) => ({ pluginName, filePath: path.join(libraryFolder, pluginName, fileName) }))
				.filter(({ filePath }) => fs.existsSync(filePath));

		// findPlugins({ folderName, fileName, innerFolderName }) -> [{ pluginName, filePath }], by name
		const findPlugins = ({ folderName, fileName, innerFolderName }) =>
			pluginFolderList
				.flatMap((pluginFolder) =>
					findIn({ libraryFolder: path.join(pluginFolder, folderName), fileName, innerFolderName }),
				)
				.sort((a, b) => (a.pluginName < b.pluginName ? -1 : 1));

		return { findPlugins };
	};

//END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
