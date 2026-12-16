'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { runAtMost } = require('../../../frameworkLib/runAtMost');
const { faultText } = require('./faultText');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const openFileLimit = 4;

const readChecksums = (checksumText) =>
	Object.fromEntries(
		checksumText
			.split('\n')
			.map((line) => /^([0-9a-f]{64}) {2}(.+)$/.exec(line))
			.filter(Boolean)
			.map(([, checksum, relativePath]) => [relativePath, checksum])
	);

const readNamedLines = (locationText) =>
	Object.fromEntries(
		locationText
			.split('\n')
			.map((line) => /^([A-Za-z][A-Za-z0-9]*):\s?(.*)$/.exec(line))
			.filter(Boolean)
			.map(([, name, value]) => [name, value.trim()])
	);

const namedFileList = ({ sourceFileName, extraSourceFileList }) => [
	sourceFileName,
	...extraSourceFileList.map((extraSourceFile) => extraSourceFile.relativePath),
];

// Every file the standard is made from is the one its checksum was taken of.
const moduleFunction =
	({ moduleName } = {}) =>
	({ standardFacts, snapshotPath }, callback) => {
		const taskList = new taskListPlus();

		const readSnapshotText = (fileName, textCallback) => {
			fs.readFile(path.join(snapshotPath, fileName), 'utf8', (readError, text) => {
				textCallback(readError ? `${moduleName}: ${readError.message}` : '', text);
			});
		};

		// --------------------------------------------------
		// READ THE TWO LISTS

		taskList.push((args, next) => {
			readSnapshotText('SHA256SUMS', (err, checksumText) => {
				next(err, { ...args, checksumByPath: err ? {} : readChecksums(checksumText) });
			});
		});

		taskList.push((args, next) => {
			readSnapshotText('standardSourceLocation', (err, locationText) => {
				next(err, { ...args, sourceLocation: err ? {} : readNamedLines(locationText) });
			});
		});

		// --------------------------------------------------
		// CHECK EACH FILE

		taskList.push((args, next) => {
			const { checksumByPath } = args;
			const verifiedFileList = standardFacts.sourceFileName ? namedFileList(standardFacts) : Object.keys(checksumByPath);

			const findFault = (relativePath, faultCallback) => {
				if (!checksumByPath[relativePath]) {
					faultCallback('', [`${relativePath} isn't listed in SHA256SUMS`]);
					return;
				}
				fs.readFile(path.join(snapshotPath, relativePath), (readError, fileBuffer) => {
					if (readError) {
						faultCallback('', [`${relativePath} can't be read: ${readError.message}`]);
						return;
					}
					const checksum = crypto.createHash('sha256').update(fileBuffer).digest('hex');
					faultCallback('', checksum === checksumByPath[relativePath] ? [] : [`${relativePath} isn't the file its checksum was taken of`]);
				});
			};

			runAtMost({ limit: openFileLimit, itemList: verifiedFileList, worker: findFault }, (err, faultListList) => {
				const problem = err || faultText({ faultList: (faultListList || []).flat() });
				next(problem && `${moduleName}: ${snapshotPath}: ${problem}`, { ...args, verifiedFileList });
			});
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(err);
				return;
			}
			const { checksumByPath, verifiedFileList, sourceLocation } = args;
			callback('', { checksumByPath, verifiedFileList, sourceLocation });
		});
	};

module.exports = moduleFunction({ moduleName });
