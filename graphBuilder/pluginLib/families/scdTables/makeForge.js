'use strict';

// The forge of a standard published as captioned HTML tables in a Markdown document.
// What differs between two such standards is in the tableProfile.

const { faultText } = require('../../../frameworkLib/faultText');
const readTables = require('./lib/readTables');
const makeWalk = require('./lib/walkTables');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, tableProfile }) => {
		const { walkTables } = makeWalk({ vocabulary: pluginLib.vocabulary, tableProfile });

		const textOfFaults = ({ faultList, where }) =>
			`${moduleName}: ${faultText({ faultList, where })}`;

		// --------------------------------------------------
		// READ

		const readSource = ({ sourcePath }, callback) => {
			pluginLib.readText({ filePath: sourcePath }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				const { tableByNumber, faultList } = readTables({ sourceText: result.text, tableProfile });
				if (faultList.length > 0) {
					callback(textOfFaults({ faultList, where: sourcePath }));
					return;
				}
				callback('', { parsed: { tableByNumber } });
			});
		};

		// the document doesn't say which version it is
		const describeSource = ({ sourceLocation }, callback) => {
			callback('', {
				selfDescribedVersion: null,
				sourceFormat: 'markdown-html-tables',
				sourceFiles: [standardFacts.sourceFileName],
				sourceUrl: sourceLocation.upstreamUrl,
			});
		};

		const describeRoot = (request, callback) => {
			callback('', {});
		};

		// --------------------------------------------------
		// BUILD

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { faultList } = walkTables({ tableByNumber: parsed.tableByNumber, graphKit });
			if (faultList.length > 0) {
				callback(textOfFaults({ faultList, where: 'the tables' }));
				return;
			}
			callback('', {});
		};

		return pluginLib.completeForge({ standardFacts, readSource, describeSource, describeRoot, buildGraph });
	};

module.exports = moduleFunction({ moduleName });
