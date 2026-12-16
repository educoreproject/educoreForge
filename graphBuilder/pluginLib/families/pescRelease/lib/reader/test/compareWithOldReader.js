'use strict';

// Reads one release, or one folder of schema files, with this reader and with the reader it replaces,
// and compares everything they give. It goes when the old program goes.
//
//     node compareWithOldReader.js --standardKey=KEY --oldProgramPath=PATH

const assert = require('assert');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readSource = require('../readSource');
const { makeReferenceResolver } = require('../../references/makeReferenceResolver');

const argumentByName = Object.fromEntries(process.argv.slice(2).map((text) => text.replace(/^--/, '').split('=')));
const { standardKey, oldProgramPath } = argumentByName;

const standardFolder = path.join(__dirname, '../../../../../../standardLib', standardKey);
const { defaultSnapshot, extraSourceFileList } = require(path.join(standardFolder, 'standardFacts.json'));
const sourcePath = path.join(standardFolder, 'sourceFiles', defaultSnapshot);
const extraSourcePathByName = Object.fromEntries(
	extraSourceFileList.map(({ inputName, relativePath }) => [inputName, path.join(sourcePath, relativePath)]),
);

const { parsePescCorpus: readOldFolder } = require(path.join(oldProgramPath, 'lib/pesc-release-forge/xsdParser'))();
const { resolveRelease: resolveOldRelease } = require(path.join(oldProgramPath, 'lib/pesc-release-forge/resolutionTable'));

// --------------------------------------------------
// THE OLD SHAPE, TURNED INTO THE NEW ONE
// Left out: the two halves of the namespace and the first annotation's text, which are said elsewhere.

const renameOldFile = ({ filename, prefixBindings, standardToken, versionToken, documentation, ...same }) => ({
	fileName: filename,
	namespaceByPrefix: prefixBindings,
	...same,
});

const readOld = (folderPath, callback) => {
	readOldFolder({ sourcePath: folderPath }, (err, result) => {
		callback(err, err ? [] : result.artifacts.map(renameOldFile));
	});
};

// The text of a content model is a property in the graph, so the order of its fields matters too.
const contentModelTexts = (fileList) => {
	const textList = [];
	JSON.stringify(fileList, (fieldName, value) => {
		if (fieldName === 'contentModelShape') {
			textList.push(JSON.stringify(value));
		}
		return value;
	});
	return textList.sort();
};

const compareFileLists = ({ what, newList, oldList }) => {
	assert.deepStrictEqual(newList, oldList);
	assert.deepStrictEqual(contentModelTexts(newList), contentModelTexts(oldList));
	const definitionCount = newList.flatMap(({ definitions }) => definitions).length;
	const elementCount = JSON.stringify(newList).split('"sequencePosition":').length - 1;
	const counts = `${newList.length} files, ${definitionCount} definitions, ${elementCount} elements`;
	process.stdout.write(`${what}: ${counts}, the same\n`);
};

// --------------------------------------------------
// COMPARE

const taskList = new taskListPlus();

taskList.push((args, next) => {
	readSource({ sourcePath, extraSourcePathByName }, (err, result) => next(err, { ...args, ...result }));
});

taskList.push((args, next) => {
	readOld(sourcePath, (err, oldList) => {
		if (!err) {
			compareFileLists({ what: standardKey, newList: args.parsed.schemaFileList, oldList });
		}
		next(err, args);
	});
});

taskList.push((args, next) => {
	if (args.parsed.donorSchemaFileList.length === 0) {
		next('', args);
		return;
	}
	readOld(path.join(sourcePath, 'donorLibraries'), (err, oldList) => {
		if (!err) {
			compareFileLists({ what: `${standardKey}, donors`, newList: args.parsed.donorSchemaFileList, oldList });
		}
		next(err, args);
	});
});

// --------------------------------------------------
// EVERY REFERENCE, AS THE OLD READER RESOLVED IT

taskList.push((args, next) => {
	readOldFolder({ sourcePath }, (err, result) => {
		if (err) {
			next(err);
			return;
		}
		const { schemaFileList } = args.parsed;
		const { resolveReference } = makeReferenceResolver({ schemaFileList });
		const { referenceList } = resolveOldRelease({ artifacts: result.artifacts });
		referenceList.forEach(({ fileName, resolvedReference }) => {
			const { writtenQName: writtenName, referencedKind: symbolSpace, isBuiltin, qualifiedName } = resolvedReference;
			const schemaFile = schemaFileList.find((file) => file.fileName === fileName);
			const { reference } = resolveReference({ schemaFile, writtenName, symbolSpace });
			assert.strictEqual(reference.target ? reference.target.qualifiedName : null, isBuiltin ? null : qualifiedName);
			assert.strictEqual(reference.localName, resolvedReference.localName);
		});
		process.stdout.write(`${standardKey}: ${referenceList.length} references, the same\n`);
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	if (err) {
		process.stderr.write(`${err}\n`);
		process.exitCode = 1;
	}
});
