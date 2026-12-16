'use strict';

// SIF, the implementation specification for North America: one spreadsheet of all objects' fields,
// and a list, made by hand, of what its RefId fields refer to.

const { faultText } = require('../../frameworkLib/faultText');
const path = require('path');

const { buildSifGraph } = require('./lib/graph/buildSifGraph');
const makeSourceReader = require('./lib/readSifSource');
const standardFacts = require('./standardFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { readText, vocabulary, readablePath, completeForge } = pluginLib;
		const { readSifSource } = makeSourceReader({ readText });

		// The file states no version of itself, and nobody publishes it in this form at any address.
		const describeSource = (request, callback) => {
			callback('', {
				selfDescribedVersion: null,
				sourceFormat: path.extname(standardFacts.sourceFileName).slice(1),
				sourceFiles: [
					standardFacts.sourceFileName,
					...standardFacts.extraSourceFileList.map(({ relativePath }) => relativePath),
				],
				sourceUrl: null,
			});
		};

		const describeRoot = (request, callback) => callback('', {});

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { faultList, unresolvedXpathList } = buildSifGraph({ parsed, graphKit, vocabulary, readablePath });
			if (faultList.length > 0) {
				callback(`${moduleName}: ${faultText({ faultList, where: 'the source' })}`);
				return;
			}
			callback('', { reports: { refIdFieldsWithoutObject: { xpathList: unresolvedXpathList } } });
		};

		return completeForge({ standardFacts, readSource: readSifSource, describeSource, describeRoot, buildGraph });
	};

module.exports = moduleFunction({ moduleName });
