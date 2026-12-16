'use strict';

// The use cases and what they refer to:
//
//     sourceFileNameList   every file of the release, as SHA256SUMS lists them
//     useCaseList          [{ sourceFileName, document }]
//     formatVersion        of the format they are all written in
//     resolutionRegistry   how a cited standard's identifiers are written out

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../../../frameworkLib/runAtMost');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 4;
const checksumFileName = 'SHA256SUMS';
const registryFileName = 'resolutionRegistry.json';
const formatVersionPattern = /\/use-case\/v([0-9.]+)\//;

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ sourcePath }, callback) => {
		const taskList = new taskListPlus();

		taskList.push((args, next) => {
			pluginLib.readText({ filePath: path.join(sourcePath, checksumFileName) }, (err, result) => {
				if (err) {
					next(`${moduleName}: ${err}`);
					return;
				}
				const sourceFileNameList = result.text
					.split('\n')
					.filter((line) => line)
					.map((line) => line.replace(/^\S+\s+/, ''));
				next('', { ...args, sourceFileNameList });
			});
		});

		taskList.push((args, next) => {
			const itemList = args.sourceFileNameList.map((sourceFileName) => ({ filePath: path.join(sourcePath, sourceFileName) }));
			runAtMost({ limit: openFileLimit, itemList, worker: pluginLib.readJson }, (err, resultList) => {
				if (err) {
					next(`${moduleName}: ${err}`);
					return;
				}
				const fileList = resultList.map(({ document }, index) => ({ sourceFileName: args.sourceFileNameList[index], document }));
				next('', { ...args, fileList });
			});
		});

		taskList.push((args, next) => {
			const useCaseList = args.fileList.filter(({ sourceFileName }) => sourceFileName.startsWith('cases/'));
			const formatList = args.fileList.filter(({ sourceFileName }) => sourceFileName.startsWith('formats/'));
			const registryList = args.fileList.filter(({ sourceFileName }) => sourceFileName === registryFileName);
			const sortedCount = useCaseList.length + formatList.length + registryList.length;

			// The cases don't say which format they are written in. That is sure only while there is one.
			if (!useCaseList.length || formatList.length !== 1 || registryList.length !== 1 || sortedCount !== args.fileList.length) {
				next(`${moduleName}: expected cases, one format and ${registryFileName}, found ${args.sourceFileNameList.join(', ')}`);
				return;
			}
			const [, formatVersion] = String(formatList[0].document.$id).match(formatVersionPattern) || [];
			if (!formatVersion) {
				next(`${moduleName}: no version in the $id of ${formatList[0].sourceFileName}`);
				return;
			}
			next('', { ...args, useCaseList, formatVersion, resolutionRegistry: registryList[0].document });
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			const { sourceFileNameList, useCaseList, formatVersion, resolutionRegistry } = args;
			callback('', { parsed: { sourceFileNameList, useCaseList, formatVersion, resolutionRegistry } });
		});
	};

module.exports = moduleFunction({ moduleName });
