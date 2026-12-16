'use strict';

// The folder's schema files that the schema sets use: { schemaFileList }. See followSchemaSets.js.
// Every .xsd and .wsdl file is used or excluded in the profile. One that is neither is a fault.

const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../../../../frameworkLib/runAtMost');
const { describeSchemaFile } = require('./describeSchemaFile');
const { followSchemaSets } = require('./followSchemaSets');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 4;
const shownFaultCount = 10;
const schemaExtensionList = ['.xsd', '.wsdl'];

const faultText = (faultList) =>
	`${moduleName}: ${faultList.length} faults\n${faultList.slice(0, shownFaultCount).join('\n')}`;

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
				const filePathList = pathList
					.filter((filePath) => schemaExtensionList.includes(path.extname(filePath)) && !excludedPaths.has(filePath))
					.sort();
				next('', { ...args, filePathList });
			});
		});

		taskList.push((args, next) => {
			const readSchema = ({ filePath }, callback) => {
				pluginLib.readText({ filePath: path.join(sourcePath, filePath) }, (err, result) => {
					callback(err, err ? undefined : { filePath, ...describeSchemaFile({ xmlText: result.text }) });
				});
			};
			const itemList = args.filePathList.map((filePath) => ({ filePath }));
			runAtMost({ limit: openFileLimit, itemList, worker: readSchema }, (err, describedList) => {
				if (err) {
					next(`${moduleName}: ${err}`);
					return;
				}
				const faultList = describedList.flatMap((described) =>
					described.faultList.map((fault) => `${described.filePath} ${fault}`),
				);
				next(faultList.length > 0 ? faultText(faultList) : '', { ...args, describedList });
			});
		});

		taskList.push((args, next) => {
			const schemaByPath = new Map(args.describedList.map(({ filePath, schema }) => [filePath, schema]));
			const { faultList, schemaFileList } = followSchemaSets({ schemaByPath, xmlSchemaProfile });
			next(faultList.length > 0 ? faultText(faultList) : '', { ...args, schemaFileList });
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			callback('', { parsed: { schemaFileList: args.schemaFileList } });
		});
	};

module.exports = moduleFunction({ moduleName });
