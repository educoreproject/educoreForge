'use strict';

const standardFacts = require('./standardFacts.json');
const sourceProfile = require('./sourceProfile.json');
const makeReadSource = require('./lib/readSource');
const makeWalk = require('./lib/walkProfile');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { walkProfile } = makeWalk({ vocabulary: pluginLib.vocabulary, sourceProfile });

		// about.csv gives a date, but no version
		const describeSource = ({ parsed }, callback) => {
			const { shapeFileName, namespaceFileName, metadataFileName, profileFileNameList } = sourceProfile;
			callback('', {
				selfDescribedVersion: null,
				sourceFormat: 'csv',
				sourceFiles: [shapeFileName, namespaceFileName, metadataFileName, ...profileFileNameList],
				sourceUrl: parsed.metadataByName.url,
			});
		};

		const describeRoot = (request, callback) => {
			callback('', {});
		};

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { faultList } = walkProfile({ parsed, graphKit });
			if (faultList.length > 0) {
				callback(`${moduleName}: ${faultList.length} faults in the source:\n${faultList.slice(0, 10).join('\n')}`);
				return;
			}
			callback('', {});
		};

		return pluginLib.completeForge({
			standardFacts,
			readSource: makeReadSource({ pluginLib, sourceProfile }),
			describeSource,
			describeRoot,
			buildGraph,
		});
	};

module.exports = moduleFunction({ moduleName });
