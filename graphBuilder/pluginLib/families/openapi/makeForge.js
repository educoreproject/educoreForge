'use strict';

const path = require('path');
const { faultText } = require('../../../frameworkLib/faultText');
const makeReadDocuments = require('./lib/readDocuments');
const referencedWalk = require('./lib/referencedWalk');
const dereferencedWalk = require('./lib/dereferencedWalk');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const walkBySourceLayout = {
	referencedSingleFile: referencedWalk,
	dereferencedMultiFile: dereferencedWalk,
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ standardFacts, openapiProfile }) => {
		const { sourceFileName } = standardFacts;
		const { sourceFormat, sourceLayout } = openapiProfile;
		const { walkDocument } = walkBySourceLayout[sourceLayout]({ vocabulary: pluginLib.vocabulary, openapiProfile });

		const readDocuments = makeReadDocuments({ readText: pluginLib.readText });

		// A standard of one file is given that file. One of several is given their folder, and its profile lists them.
		const sourceFileNameList = sourceFileName ? [sourceFileName] : openapiProfile.sourceFileNameList;

		// --------------------------------------------------
		// READ

		const readSource = ({ sourcePath }, callback) => {
			const sourceFolder = sourceFileName ? path.dirname(sourcePath) : sourcePath;

			readDocuments({ sourceFolder, sourceFileNameList, sourceFormat }, (err, parsed) => {
				if (err) {
					callback(`${moduleName}: ${err}`);
					return;
				}
				callback('', { parsed });
			});
		};

		const describeSource = ({ parsed, sourceLocation }, callback) => {
			const versionList = [...new Set(parsed.documentList.map(({ document }) => document.info.version))];
			if (versionList.length > 1) {
				callback(`${moduleName}: the files state different versions: ${versionList.join(', ')}`);
				return;
			}
			callback('', {
				selfDescribedVersion: versionList[0],
				sourceFormat: `openapi-${sourceFormat}`,
				sourceFiles: sourceFileNameList,
				sourceUrl: sourceLocation.upstreamUrl,
			});
		};

		const describeRoot = ({ parsed }, callback) => {
			const { description } = parsed.documentList[0].document.info;
			callback('', description ? { description } : {});
		};

		// --------------------------------------------------
		// BUILD

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { faultList } = walkDocument({ documentList: parsed.documentList, graphKit });
			if (faultList.length > 0) {
				callback(`${moduleName}: ${faultText({ faultList, where: 'the source' })}`);
				return;
			}
			callback('', {});
		};

		return pluginLib.completeForge({ standardFacts, readSource, describeSource, describeRoot, buildGraph });
	};

module.exports = moduleFunction({ moduleName });
