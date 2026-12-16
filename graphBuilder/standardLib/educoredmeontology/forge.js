'use strict';

const { faultText } = require('../../frameworkLib/faultText');
const standardFacts = require('./standardFacts.json');
const sourceProfile = require('./sourceProfile.json');
const makeReadSource = require('./lib/readSource');
const findVersion = require('./lib/findVersion');
const makeWalk = require('./lib/walkOntology');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { sourceFileNameList, versionFileName } = sourceProfile;
		const { walkOntology } = makeWalk({ vocabulary: pluginLib.vocabulary, sourceProfile });

		const describeSource = ({ parsed }, callback) => {
			const { err, version } = findVersion({ fileList: parsed.fileList, versionFileName });
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			callback('', {
				selfDescribedVersion: version,
				sourceFormat: 'turtle',
				sourceFiles: sourceFileNameList,
				sourceUrl: null,
			});
		};

		const describeRoot = (request, callback) => {
			callback('', {});
		};

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { faultList } = walkOntology({ parsed, graphKit });
			if (faultList.length > 0) {
				callback(`${moduleName}: ${faultText({ faultList, where: 'the source' })}`);
				return;
			}
			callback('', {});
		};

		return pluginLib.completeForge({
			standardFacts,
			readSource: makeReadSource({ pluginLib, sourceFileNameList }),
			describeSource,
			describeRoot,
			buildGraph,
		});
	};

module.exports = moduleFunction({ moduleName });
