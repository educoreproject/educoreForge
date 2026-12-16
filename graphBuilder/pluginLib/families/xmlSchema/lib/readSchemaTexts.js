'use strict';

// The text of every .xsd and .wsdl file below a folder, by path, except those the profile excludes:
// { schemaTextList: [{ filePath, xmlText }], excludedPathList }

const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../../../../frameworkLib/runAtMost');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 4;
const schemaExtensionList = ['.xsd', '.wsdl'];

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib, xmlSchemaProfile }) =>
	({ sourcePath }, callback) => {
		const excludedPaths = new Set(xmlSchemaProfile.excludedFileList.map(({ filePath }) => filePath));
		const taskList = new taskListPlus();

		taskList.push((args, next) => {
			fs.readdir(sourcePath, { recursive: true }, (readError, pathList) => {
				if (readError) {
					next(`${moduleName}: ${readError.message}`);
					return;
				}
				const schemaPathList = pathList.filter((filePath) => schemaExtensionList.includes(path.extname(filePath))).sort();
				next('', {
					...args,
					itemList: schemaPathList.filter((filePath) => !excludedPaths.has(filePath)).map((filePath) => ({ filePath })),
					excludedPathList: schemaPathList.filter((filePath) => excludedPaths.has(filePath)),
				});
			});
		});

		taskList.push((args, next) => {
			const readSchema = ({ filePath }, callback) => {
				pluginLib.readText({ filePath: path.join(sourcePath, filePath) }, (err, result) => {
					callback(err, err ? undefined : { filePath, xmlText: result.text });
				});
			};
			runAtMost({ limit: openFileLimit, itemList: args.itemList, worker: readSchema }, (err, schemaTextList) => {
				next(err ? `${moduleName}: ${err}` : '', { ...args, schemaTextList });
			});
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			callback('', { schemaTextList: args.schemaTextList, excludedPathList: args.excludedPathList });
		});
	};

module.exports = moduleFunction({ moduleName });
