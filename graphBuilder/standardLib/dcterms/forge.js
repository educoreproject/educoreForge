'use strict';

const standardFacts = require('./standardFacts.json');
const termProfile = require('./termProfile.json');
const makeReadSource = require('./lib/readSource');
const makeWalk = require('./lib/walkTerms');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { walkTerms } = makeWalk({ vocabulary: pluginLib.vocabulary, termProfile });

		// the file doesn't say which version it is
		const describeSource = ({ sourceLocation }, callback) => {
			callback('', {
				selfDescribedVersion: null,
				sourceFormat: 'n-triples',
				sourceFiles: [standardFacts.sourceFileName],
				sourceUrl: sourceLocation.upstreamUrl,
			});
		};

		const describeRoot = (request, callback) => {
			callback('', {});
		};

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { faultList } = walkTerms({ ...parsed, graphKit });
			if (faultList.length > 0) {
				callback(`${moduleName}: ${faultList.length} faults in the source:\n${faultList.slice(0, 10).join('\n')}`);
				return;
			}
			callback('', {});
		};

		return pluginLib.completeForge({
			standardFacts,
			readSource: makeReadSource({ pluginLib }),
			describeSource,
			describeRoot,
			buildGraph,
		});
	};

module.exports = moduleFunction({ moduleName });
