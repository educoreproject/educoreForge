'use strict';

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const readDocument = require('./lib/readDocument');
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

		// A standard of one file is given that file. One of several is given their folder, and its profile lists them.
		const sourceFileNameList = sourceFileName ? [sourceFileName] : openapiProfile.sourceFileNameList;
		const pathOfFile = ({ sourcePath, fileName }) => (sourceFileName ? sourcePath : path.join(sourcePath, fileName));

		// --------------------------------------------------
		// READ

		const readSource = ({ sourcePath }, callback) => {
			const taskList = new taskListPlus();

			sourceFileNameList.forEach((fileName) => {
				taskList.push((args, next) => {
					const localCallback = (err, result) => {
						if (err) {
							next(`${moduleName}: ${err}`);
							return;
						}
						const { document } = result;
						next('', { ...args, documentList: [...args.documentList, { sourceFileName: fileName, document }] });
					};
					readDocument({ sourcePath: pathOfFile({ sourcePath, fileName }), sourceFormat }, localCallback);
				});
			});

			pipeRunner(taskList.getList(), { documentList: [] }, (err, args) => {
				if (err) {
					callback(err);
					return;
				}
				callback('', { parsed: { documentList: args.documentList } });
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
				callback(`${moduleName}: ${faultList.length} faults in the source:\n${faultList.slice(0, 10).join('\n')}`);
				return;
			}
			callback('', {});
		};

		return pluginLib.completeForge({ standardFacts, readSource, describeSource, describeRoot, buildGraph });
	};

module.exports = moduleFunction({ moduleName });
