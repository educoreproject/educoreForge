'use strict';

// A release's source folder as plain data:
//
//     schemaFileList        the folder's schema files, by name
//     donorSchemaFileList   later editions of its libraries, whose documentation it may borrow
//     releaseManifest       releaseManifestEntry.json: which files make the release, and its dates

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../../../../../frameworkLib/runAtMost');
const { listSchemaFiles } = require('./listSchemaFiles');
const { readSchemaFile } = require('./readSchemaFile');
const { listReferences } = require('../references/listReferences');
const { makeReferenceResolver } = require('../references/makeReferenceResolver');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 4;
const shownFaultCount = 10;
const donorInputNamePrefix = 'documentationDonor:';

// What the node of the release says. A field may be null, but it has to be there.
const entryFieldList = [
	'releaseName',
	'standard',
	'version',
	'closureDigest',
	'closureDate',
	'closureDateEvidence',
	'verdict',
	'pinDecisionsApplied',
	'librariesNamed',
	'memberFiles',
];

const findMissingFields = ({ releaseEntry, copiedFromManifest }) => [
	...entryFieldList.filter((fieldName) => releaseEntry?.[fieldName] === undefined).map((fieldName) => `releaseEntry.${fieldName}`),
	...(copiedFromManifest?.manifestFormat === undefined ? ['copiedFromManifest.manifestFormat'] : []),
	...(copiedFromManifest?.sourceCorpus?.corpusDigest === undefined ? ['copiedFromManifest.sourceCorpus.corpusDigest'] : []),
];

// The entry lists the release's files with their checksums. Those read have to be the same ones.
const findMemberFaults = ({ schemaFileList, releaseManifest }) => {
	const memberList = releaseManifest.releaseEntry.memberFiles;
	const checksumByFileName = new Map(memberList.map(({ filename, sha256 }) => [filename, sha256]));
	const readFileNames = new Set(schemaFileList.map(({ fileName }) => fileName));
	return [
		...schemaFileList
			.filter(({ fileName }) => !checksumByFileName.has(fileName))
			.map(({ fileName }) => `${fileName} isn't one of its files`),
		...schemaFileList
			.filter(({ fileName, sha256 }) => checksumByFileName.has(fileName) && checksumByFileName.get(fileName) !== sha256)
			.map(({ fileName }) => `${fileName} has another checksum there`),
		...memberList.filter(({ filename }) => !readFileNames.has(filename)).map(({ filename }) => `${filename} wasn't found`),
	];
};

const findReferenceFaults = ({ schemaFileList }) => {
	const { faultList, resolveReference } = makeReferenceResolver({ schemaFileList });
	const unresolvedFaultList = schemaFileList
		.flatMap((schemaFile) => listReferences({ schemaFile }))
		.map((reference) => resolveReference(reference).err)
		.filter((err) => err);
	return [...faultList, ...unresolvedFaultList];
};

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) =>
	({ sourcePath, extraSourcePathByName }, callback) => {
		const taskList = new taskListPlus();

		// --------------------------------------------------
		// THE RELEASE'S SCHEMA FILES

		taskList.push((args, next) => {
			listSchemaFiles(args, (err, result) => {
				next(err ? `${moduleName}: ${err}` : '', { ...args, ...result });
			});
		});

		taskList.push((args, next) => {
			const itemList = args.schemaFileNameList.map((fileName) => ({ filePath: path.join(args.sourcePath, fileName) }));
			const localCallback = (err, schemaFileList) => {
				if (err) {
					next(`${moduleName}: ${err}`);
					return;
				}
				next('', { ...args, schemaFileList });
			};
			runAtMost({ limit: openFileLimit, itemList, worker: readSchemaFile }, localCallback);
		});

		taskList.push((args, next) => {
			const messageFileNameList = args.schemaFileList.filter(({ layer }) => layer === 'message').map(({ fileName }) => fileName);
			if (messageFileNameList.length !== 1) {
				next(`${moduleName}: a release has one message file. These are: ${messageFileNameList.join(', ') || 'none'}`);
				return;
			}
			const { definitions } = args.schemaFileList.find(({ layer }) => layer === 'message');
			const rootNameList = definitions.filter(({ kind }) => kind === 'element').map(({ name }) => name);
			if (rootNameList.length !== 1) {
				next(`${moduleName}: ${messageFileNameList[0]} has to define one element. It has: ${rootNameList.join(', ') || 'none'}`);
				return;
			}
			next('', args);
		});

		taskList.push((args, next) => {
			const faultList = findReferenceFaults(args);
			if (faultList.length) {
				next(`${moduleName}: ${faultList.length} names without one meaning\n${faultList.slice(0, shownFaultCount).join('\n')}`);
				return;
			}
			next('', args);
		});

		// --------------------------------------------------
		// THE DONORS, IF IT HAS ANY

		taskList.push((args, next) => {
			const itemList = Object.keys(args.extraSourcePathByName)
				.filter((inputName) => inputName.startsWith(donorInputNamePrefix))
				.sort()
				.map((inputName) => ({ filePath: args.extraSourcePathByName[inputName] }));
			const localCallback = (err, donorSchemaFileList) => {
				if (err) {
					next(`${moduleName}: donor ${err}`);
					return;
				}
				next('', { ...args, donorSchemaFileList });
			};
			runAtMost({ limit: openFileLimit, itemList, worker: readSchemaFile }, localCallback);
		});

		// --------------------------------------------------
		// THE RELEASE'S MANIFEST ENTRY

		taskList.push((args, next) => {
			const { releaseManifestEntry: manifestPath } = args.extraSourcePathByName;
			if (!manifestPath) {
				next(`${moduleName}: extraSourceFileList in standardFacts.json has no releaseManifestEntry`);
				return;
			}
			pluginLib.readJson({ filePath: manifestPath }, (err, result) => {
				if (err) {
					next(`${moduleName}: ${err}`);
					return;
				}
				const missingFieldList = findMissingFields(result.document);
				if (missingFieldList.length > 0) {
					next(`${moduleName}: ${manifestPath} lacks ${missingFieldList.join(', ')}`);
					return;
				}
				const memberFaultList = findMemberFaults({ ...args, releaseManifest: result.document });
				if (memberFaultList.length > 0) {
					next(`${moduleName}: ${manifestPath}: ${memberFaultList.join(', ')}`);
					return;
				}
				next('', { ...args, releaseManifest: result.document });
			});
		});

		pipeRunner(taskList.getList(), { sourcePath, extraSourcePathByName }, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			const { schemaFileList, donorSchemaFileList, releaseManifest } = args;
			callback('', { parsed: { schemaFileList, donorSchemaFileList, releaseManifest } });
		});
	};

module.exports = moduleFunction({ moduleName });
