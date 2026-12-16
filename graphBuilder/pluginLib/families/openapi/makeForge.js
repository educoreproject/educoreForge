'use strict';

const readDocument = require('./lib/readDocument');
const referencedWalk = require('./lib/referencedWalk');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const walkBySourceLayout = {
	referencedSingleFile: referencedWalk,
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, openapiProfile }) => {
		const { walkDocument } = walkBySourceLayout[openapiProfile.sourceLayout]({
			vocabulary: pluginLib.vocabulary,
			openapiProfile,
		});

		// --------------------------------------------------
		// READ

		const readSource = ({ sourcePath }, callback) => {
			readDocument({ sourcePath, sourceFormat: openapiProfile.sourceFormat }, (err, result) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				callback('', { parsed: { document: result.document } });
			});
		};

		const describeSource = ({ parsed, sourceLocation }, callback) => {
			callback('', {
				selfDescribedVersion: parsed.document.info.version,
				sourceFormat: `openapi-${openapiProfile.sourceFormat}`,
				sourceFiles: [standardFacts.sourceFileName],
				sourceUrl: sourceLocation.upstreamUrl,
			});
		};

		const describeRoot = ({ parsed }, callback) => {
			const { description } = parsed.document.info;
			callback('', description ? { description } : {});
		};

		// --------------------------------------------------
		// BUILD

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { faultList } = walkDocument({ document: parsed.document, graphKit });
			if (faultList.length > 0) {
				callback(`${moduleName}: ${faultList.length} faults in the source:\n${faultList.slice(0, 10).join('\n')}`);
				return;
			}
			callback('', {});
		};

		return pluginLib.completeForge({ standardFacts, readSource, describeSource, describeRoot, buildGraph });
	};

module.exports = moduleFunction({ moduleName });
