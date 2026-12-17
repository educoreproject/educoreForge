'use strict';

// Every write to the address file goes into a copy, and the copy takes the live file's place only when it is
// whole: clone the live file, write into the clone, read the clone back read-only as the website does, then
// rename it over the live path. A rename is atomic, so readers see the old file or the new one, never half of
// one, and never wait for a writer (review 2 measured readers shut out for 25 of a publish's 40 seconds). A
// write killed at any point leaves the live file untouched; a mistake goes with the clone. dryRun does every
// step but the rename.
//
//     writeByCopy({ addressFilePath, dryRun, write, readBack }, callback)
//         write({ copyFilePath }, done)          done(err, { changedFile, ...whatToReport })
//         readBack({ addressFile }, done)        done(err), on the clone opened read-only
//     gives { ...whatToReport, readableReadOnly: true, replacedLiveFile, readerNotice when it was replaced }
//
// The clone's name, <live>.publishing, is also the lock: it is made only if it isn't there, so a second
// writer is refused while one runs. A write killed halfway leaves it behind, and the next is refused, naming it.

const fs = require('fs');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { confirmReadable } = require('./confirmReadable');

const copySuffix = '.publishing';

// COPYFILE_FICLONE clones where the disk can (APFS: an instant, whatever the size) and copies where it can't.
const copyFlags = fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE;

const removeCopy = ({ copyFilePath }, callback) =>
	fs.rm(copyFilePath, { force: true }, (err) => fs.rm(`${copyFilePath}-journal`, { force: true }, (journalErr) => callback(err || journalErr)));

const writeByCopy = ({ addressFilePath, dryRun, write, readBack }, callback) => {
	const copyFilePath = `${addressFilePath}${copySuffix}`;
	const taskList = new taskListPlus();
	let copyIsOurs = false;

	// The rename puts a file where the link was, and the file the link pointed to would never change.
	taskList.push((args, next) => {
		fs.lstat(addressFilePath, (err, fileStatus) => {
			const refusal = err ? `${addressFilePath} cannot be read: ${err.message}` : fileStatus.isSymbolicLink() ? `${addressFilePath} is a link; give the path of the file itself` : '';
			next(refusal, args);
		});
	});

	taskList.push((args, next) => {
		const journalFilePath = `${addressFilePath}-journal`;
		next(fs.existsSync(journalFilePath) ? `${addressFilePath} has a journal beside it (${journalFilePath}): a write to the live file was stopped halfway. Open it to write once, and that write is undone` : '', args);
	});

	taskList.push((args, next) => {
		fs.copyFile(addressFilePath, copyFilePath, copyFlags, (err) => {
			if (err && err.code === 'EEXIST') {
				next(`${copyFilePath} is there: a publish is running, or one was stopped. The live file was not touched either way. If none is running, remove ${copyFilePath} (and any -journal beside it)`);
				return;
			}
			copyIsOurs = !err;
			next(err ? `copying ${addressFilePath} to ${copyFilePath}: ${err.message}` : '', args);
		});
	});

	taskList.push((args, next) => write({ copyFilePath }, (err, written) => next(err, { ...args, written })));

	taskList.push((args, next) => confirmReadable({ addressFilePath: copyFilePath, readBack }, (err, confirmed) => next(err, { ...args, confirmed })));

	taskList.push((args, next) => {
		if (dryRun || !args.written.changedFile) {
			removeCopy({ copyFilePath }, (err) => next(err && `removing ${copyFilePath}: ${err.message}`, { ...args, replacedLiveFile: false }));
			return;
		}
		fs.rename(copyFilePath, addressFilePath, (err) => next(err && `putting ${copyFilePath} in place of ${addressFilePath}: ${err.message}`, { ...args, replacedLiveFile: !err }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			// The copy is ours only when this run made it; one that was there already belongs to someone else.
			const finishRefusal = () => callback(err);
			if (copyIsOurs) {
				removeCopy({ copyFilePath }, finishRefusal);
				return;
			}
			finishRefusal();
			return;
		}
		const { changedFile, ...whatToReport } = args.written;
		// A reader that opened the file before the rename goes on reading the old one: the website opens it once.
		const readerNotice = args.replacedLiveFile ? { readerNotice: `restart any website that reads ${addressFilePath}: until it does, it answers from the file it opened before this write` } : {};
		callback('', { ...whatToReport, ...args.confirmed, replacedLiveFile: args.replacedLiveFile, ...readerNotice });
	});
};

module.exports = { writeByCopy, copySuffix };
