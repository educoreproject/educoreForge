'use strict';

// What the files of a release say: readSourceFolder({ sourceFolder }, callback) gives { statementByKey }.
//
// Both the core and the teacher preparation model have files of the model and files of descriptor
// values, so there are four folders.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const makeFolderParser = require('../parseFolder');
const { readDescriptorText } = require('./readDescriptorText');
const { readModelText } = require('./readModelText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const parseModelFile = ({ text, sourceFileName }, callback) => {
	const { fault, statementList } = readModelText({ text, fileName: sourceFileName });
	callback(fault, { statementList });
};
const parseDescriptorFile = ({ text, sourceFileName }, callback) =>
	readDescriptorText({ text, fileName: sourceFileName }, callback);

const folderList = [
	{ inputName: 'metaEdModel', fileExtension: '.metaed', parseFile: parseModelFile },
	{ inputName: 'tpdmCommunityModel', fileExtension: '.metaed', parseFile: parseModelFile },
	{ inputName: 'descriptorCodeValues', fileExtension: '.xml', parseFile: parseDescriptorFile },
	{ inputName: 'tpdmDescriptorCodeValues', fileExtension: '.xml', parseFile: parseDescriptorFile },
];

// The teacher preparation model repeats some values of the core. The same thing said twice is one
// statement. Two different things said of one place are a fault.
const joinStatements = ({ statementList, addStatement }) => {
	const statementByKey = new Map();
	const faultList = statementList
		.filter(({ statementKey, statement }) => {
			const earlier = statementByKey.get(statementKey);
			return !earlier || earlier.valueText !== statement.valueText;
		})
		.map(({ statementKey, statement }) => addStatement({ statementByKey, statementKey, statement }))
		.filter(Boolean);
	return { faultList, statementByKey };
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ readText, addStatement }) => {
		const { parseFolder } = makeFolderParser({ readText });

		const readSourceFolder = ({ sourceFolder }, callback) => {
			const taskList = new taskListPlus();

			folderList.forEach((folder) => {
				taskList.push((args, next) => {
					parseFolder({ sourcePath: sourceFolder, ...folder }, (err, result) => {
						if (err) {
							next(`${moduleName}: ${err}`);
							return;
						}
						const foundList = result.parsedFileList.flatMap(({ parsedFile }) => parsedFile.statementList);
						next('', { ...args, statementList: [...args.statementList, ...foundList] });
					});
				});
			});

			pipeRunner(taskList.getList(), { statementList: [] }, (err, args) => {
				if (err) {
					callback(err);
					return;
				}
				const { faultList, statementByKey } = joinStatements({ statementList: args.statementList, addStatement });
				callback(faultList.length > 0 ? `${moduleName}: ${faultList[0]}` : '', { statementByKey });
			});
		};

		return { readSourceFolder };
	};

module.exports = moduleFunction({ moduleName });
