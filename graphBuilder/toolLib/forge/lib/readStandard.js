'use strict';

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { faultText } = require('../../../frameworkLib/faultText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ callPlugin }) =>
	({ standardKey, standardFacts, snapshotPath, checksumByPath, sourceLocation }, callback) => {
		const { sourceFileName, extraSourceFileList, logicalSourceFileNameList } = standardFacts;
		const taskList = new taskListPlus();

		const callForge = ({ methodName, request }, resultCallback) => {
			callPlugin({ pluginKind: 'forge', pluginName: standardKey, methodName, request }, resultCallback);
		};

		// --------------------------------------------------
		// READ THE SOURCE

		taskList.push((args, next) => {
			const request = {
				sourcePath: sourceFileName ? path.join(snapshotPath, sourceFileName) : snapshotPath,
				extraSourcePathByName: Object.fromEntries(
					extraSourceFileList.map(({ inputName, relativePath }) => [inputName, path.join(snapshotPath, relativePath)])
				),
			};
			callForge({ methodName: 'readSource', request }, (err, result) => {
				next(err, { ...args, parsed: err ? undefined : result.parsed });
			});
		});

		// --------------------------------------------------
		// ASK WHAT IT SAYS OF ITSELF

		taskList.push((args, next) => {
			callForge({ methodName: 'describeSource', request: { parsed: args.parsed, sourceLocation } }, (err, sourceFacts) => {
				next(err, { ...args, sourceFacts });
			});
		});

		taskList.push((args, next) => {
			const faultList = args.sourceFacts.sourceFiles
				.filter((fileName) => !checksumByPath[fileName] && !logicalSourceFileNameList.includes(fileName))
				.map((fileName) => `the source file ${fileName} is neither in SHA256SUMS nor in logicalSourceFileNameList`);
			next(faultText({ faultList }), args);
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			callback('', { parsed: args.parsed, sourceFacts: args.sourceFacts });
		});
	};

module.exports = moduleFunction({ moduleName });
