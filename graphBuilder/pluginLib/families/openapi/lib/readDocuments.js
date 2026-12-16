'use strict';

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const makeReadDocument = require('./readDocument');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// A standard's documents, in the order of the list: [{ sourceFileName, document }].
const moduleFunction =
	({ moduleName } = {}) =>
	({ readText }) =>
	({ sourceFolder, sourceFileNameList, sourceFormat }, callback) => {
		const readDocument = makeReadDocument({ readText });
		const taskList = new taskListPlus();

		sourceFileNameList.forEach((sourceFileName) => {
			taskList.push((args, next) => {
				const localCallback = (err, result) => {
					if (err) {
						next(`${moduleName}: ${err}`);
						return;
					}
					const { document } = result;
					next('', { ...args, documentList: [...args.documentList, { sourceFileName, document }] });
				};
				readDocument({ sourcePath: path.join(sourceFolder, sourceFileName), sourceFormat }, localCallback);
			});
		});

		pipeRunner(taskList.getList(), { documentList: [] }, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			callback('', { documentList: args.documentList });
		});
	};

module.exports = moduleFunction({ moduleName });
