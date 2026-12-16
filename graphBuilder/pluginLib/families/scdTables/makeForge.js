'use strict';

// The forge of a standard published as captioned HTML tables in a Markdown document.
// What differs between two such standards is in the tableProfile.

const readTables = require('./lib/readTables');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ tableProfile }) => {
		const readSource = ({ sourcePath }, callback) => {
			pluginLib.readText({ filePath: sourcePath }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { tableByNumber, faultList } = readTables({ sourceText: result.text, tableProfile });
				if (faultList.length > 0) {
					callback(`${moduleName}: ${faultList.length} faults in ${sourcePath}:\n${faultList.slice(0, 10).join('\n')}`);
					return;
				}
				callback('', { parsed: { tableByNumber } });
			});
		};

		return { readSource };
	};

module.exports = moduleFunction({ moduleName });
