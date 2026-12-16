'use strict';

// Reads a release of the Ed-Fi standard: readEdfiSource({ sourcePath }, callback) gives
//
//     { parsed: { projectVersion, constructList, codeValueListByDescriptorName } }
//
// The source is four folders: the model in MetaEd and its descriptors' values in XML, each once for
// the core and once for the teacher preparation model (TPDM). The core comes first.

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { joinDescriptorValues } = require('./descriptorValues/joinDescriptorValues');
const { parseDescriptorFile } = require('./descriptorValues/parseDescriptorFile');
const { parseMetaEd } = require('./metaEd/parseMetaEd');
const makeFolderParser = require('./parseFolder');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction =
	({ moduleName } = {}) =>
	({ readText, readJson }) => {
		const { parseFolder } = makeFolderParser({ readText });

		const parseModelFile = ({ text, sourceFileName }, callback) => {
			const { fault, constructList } = parseMetaEd({ text, sourceFileName });
			callback(fault, { constructList });
		};

		const readEdfiSource = ({ sourcePath }, callback) => {
			const taskList = new taskListPlus();

			const parseFolders = ({ inputNameList, fileExtension, parseFile, resultName }) =>
				inputNameList.forEach((inputName) => {
					taskList.push((args, next) => {
						parseFolder({ sourcePath, inputName, fileExtension, parseFile }, (err, result) => {
							if (err) {
								next(`${moduleName}: ${err}`);
								return;
							}
							next('', { ...args, [resultName]: [...(args[resultName] || []), ...result.parsedFileList] });
						});
					});
				});

			// --------------------------------------------------
			// WHICH VERSION IT IS

			taskList.push((args, next) => {
				const filePath = path.join(sourcePath, 'metaEdModel', 'package.json');
				readJson({ filePath }, (err, result) => {
					if (err) {
						next(`${moduleName}: ${err}`);
						return;
					}
					// The file's "version" is another: that of the package, not of the standard.
					const projectVersion = result.document.metaEdProject?.projectVersion;
					next(projectVersion ? '' : `${moduleName}: ${filePath} has no metaEdProject.projectVersion`, {
						...args,
						projectVersion,
					});
				});
			});

			// --------------------------------------------------
			// THE MODEL

			parseFolders({
				inputNameList: ['metaEdModel', 'tpdmCommunityModel'],
				fileExtension: '.metaed',
				parseFile: parseModelFile,
				resultName: 'modelFileList',
			});

			taskList.push((args, next) => {
				const constructList = args.modelFileList.flatMap(({ sourceInputName, sourceFileRelativePath, parsedFile }) =>
					parsedFile.constructList.map((construct) => ({ ...construct, sourceInputName, sourceFileRelativePath })),
				);
				next('', { ...args, constructList });
			});

			// --------------------------------------------------
			// THE DESCRIPTORS' VALUES

			parseFolders({
				inputNameList: ['descriptorCodeValues', 'tpdmDescriptorCodeValues'],
				fileExtension: '.xml',
				parseFile: parseDescriptorFile,
				resultName: 'descriptorFileList',
			});

			taskList.push((args, next) => {
				const { fault, codeValueListByDescriptorName } = joinDescriptorValues({
					parsedFileList: args.descriptorFileList,
				});
				next(fault, { ...args, codeValueListByDescriptorName });
			});

			pipeRunner(taskList.getList(), {}, (err, args) => {
				if (err) {
					callback(err);
					return;
				}
				const { projectVersion, constructList, codeValueListByDescriptorName } = args;
				callback('', { parsed: { projectVersion, constructList, codeValueListByDescriptorName } });
			});
		};

		return { readEdfiSource };
	};

module.exports = moduleFunction({ moduleName });
