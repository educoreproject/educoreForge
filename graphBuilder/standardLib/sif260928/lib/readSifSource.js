'use strict';

// Reads a release of the SIF specification and the list of what its RefId fields refer to:
// readSifSource({ sourcePath, extraSourcePathByName }, callback) gives
//
//     { parsed: { fieldList, tableTitleByRefIdName } }

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { parseRefIdMap } = require('./parseRefIdMap');
const { parseSpecification } = require('./parseSpecification');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ readText }) => {
		const readSifSource = ({ sourcePath, extraSourcePathByName }, callback) => {
			const taskList = new taskListPlus();

			const readAndParse = ({ filePath, parse, resultName }) =>
				taskList.push((args, next) => {
					readText({ filePath }, (err, result) => {
						if (err) {
							next(`${moduleName}: ${err}`);
							return;
						}
						const { fault, ...parsed } = parse({ text: result.text, sourceFileName: path.basename(filePath) });
						next(fault && `${moduleName}: ${fault}`, { ...args, [resultName]: parsed[resultName] });
					});
				});

			readAndParse({ filePath: sourcePath, parse: parseSpecification, resultName: 'fieldList' });
			readAndParse({
				filePath: extraSourcePathByName.refIdResolutionMap,
				parse: parseRefIdMap,
				resultName: 'tableTitleByRefIdName',
			});

			pipeRunner(taskList.getList(), {}, (err, args) => {
				if (err) {
					callback(err);
					return;
				}
				const { fieldList, tableTitleByRefIdName } = args;
				callback('', { parsed: { fieldList, tableTitleByRefIdName } });
			});
		};

		return { readSifSource };
	};

module.exports = moduleFunction({ moduleName });
