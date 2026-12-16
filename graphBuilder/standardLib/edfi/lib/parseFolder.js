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

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ readText }) => {
		const parseFolder = ({ sourcePath, inputName, fileExtension, parseFile }, callback) => {
			const taskList = new taskListPlus();

			// --------------------------------------------------
			// LIST THE FILES

			taskList.push((args, next) => {
				fs.readdir(path.join(sourcePath, inputName), { recursive: true }, (err, entryNameList) => {
					if (err) {
						next(`${moduleName}: ${err.message}`);
						return;
					}
					const sourceFileNameList = entryNameList
						.filter((entryName) => entryName.endsWith(fileExtension))
						.sort()
						.map((entryName) => `${inputName}/${entryName}`);
					next('', { ...args, sourceFileNameList });
				});
			});

			// --------------------------------------------------
			// READ AND PARSE EACH

			taskList.push((args, next) => {
				const fileTaskList = new taskListPlus();

				args.sourceFileNameList.forEach((sourceFileName) => {
					fileTaskList.push((fileArgs, nextFile) => {
						readText({ filePath: path.join(sourcePath, sourceFileName) }, (err, result) =>
							nextFile(err, { ...fileArgs, text: result?.text }),
						);
					});
					fileTaskList.push((fileArgs, nextFile) => {
						parseFile({ text: fileArgs.text, sourceFileName }, (err, parsedFile) => {
							if (err) {
								nextFile(err);
								return;
							}
							fileArgs.parsedFileList.push({
								sourceInputName: inputName,
								sourceFileRelativePath: sourceFileName,
								parsedFile,
							});
							nextFile('', fileArgs);
						});
					});
				});

				pipeRunner(fileTaskList.getList(), { parsedFileList: [] }, (err, fileArgs) =>
					next(err, { ...args, parsedFileList: fileArgs?.parsedFileList }),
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
