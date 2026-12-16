'use strict';

// Reads and parses every file of one kind in a source folder, and in the folders below it.
//
//     parseFolder({ sourcePath, inputName, fileExtension, parseFile }, callback)
//     parseFile({ text, sourceFileName }, callback)
//
// Gives { parsedFileList }, one { sourceInputName, sourceFileRelativePath, parsedFile } for each, in
// the order of their names.

const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../../../frameworkLib/runAtMost');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 20;

const moduleFunction =
	({ moduleName } = {}) =>
	({ readText }) => {
		const parseFolder = ({ sourcePath, inputName, fileExtension, parseFile }, callback) => {
			const taskList = new taskListPlus();

			// --------------------------------------------------
			// LIST THE FILES

			taskList.push((args, next) => {
				const folderPath = path.join(sourcePath, inputName);
				fs.readdir(folderPath, { recursive: true }, (err, entryNameList) => {
					if (err) {
						next(`${moduleName}: ${err.message}`);
						return;
					}
					const sourceFileNameList = entryNameList
						.filter((entryName) => entryName.endsWith(fileExtension))
						.sort()
						.map((entryName) => `${inputName}/${entryName}`);
					// Without this, a release that names its files otherwise would read as an empty model.
					if (sourceFileNameList.length === 0) {
						next(`${moduleName}: no ${fileExtension} file in ${folderPath}`);
						return;
					}
					next('', { ...args, sourceFileNameList });
				});
			});

			// --------------------------------------------------
			// READ AND PARSE THEM

			const parseOneFile = (sourceFileName, done) => {
				readText({ filePath: path.join(sourcePath, sourceFileName) }, (err, result) => {
					if (err) {
						done(err);
						return;
					}
					parseFile({ text: result.text, sourceFileName }, (parseError, parsedFile) =>
						done(parseError, { sourceInputName: inputName, sourceFileRelativePath: sourceFileName, parsedFile }),
					);
				});
			};

			taskList.push((args, next) => {
				const { sourceFileNameList } = args;
				runAtMost({ limit: openFileLimit, itemList: sourceFileNameList, worker: parseOneFile }, (err, parsedFileList) =>
					next(err, { ...args, parsedFileList }),
				);
			});

			pipeRunner(taskList.getList(), {}, (err, args) => {
				if (err) {
					callback(err);
					return;
				}
				callback('', { parsedFileList: args.parsedFileList });
			});
		};

		return { parseFolder };
	};

module.exports = moduleFunction({ moduleName });
