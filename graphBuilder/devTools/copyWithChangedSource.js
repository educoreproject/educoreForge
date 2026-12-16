'use strict';

// Makes a copy of this program in which one source file has one change, with its checksum corrected.
// A run of the copy shows whether a change of the source changes the block.
//
//     node devTools/copyWithChangedSource.js --changeFilePath=PATH --newFolder=PATH
//
// The change file says which file, and replaces oldText, where it first comes after afterText, by
// newText. The copy is a clone, which takes no space, so newFolder must be on the same disk. It holds
// publishers' files: keep it out of every repository, and remove it afterwards.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const commandLineParser = require('qtools-parse-command-line');

const programFolder = path.join(__dirname, '..');
const checksumFileName = 'SHA256SUMS';

const stopWith = (text) => {
	process.stderr.write(`copyWithChangedSource: ${text}\n`);
	process.exit(1);
};

const { values } = commandLineParser.getParameters({ noFunctions: true });
const [changeFilePath] = values.changeFilePath || [];
const [newFolder] = values.newFolder || [];
if (!changeFilePath || !newFolder) {
	stopWith('give --changeFilePath and --newFolder');
}
if (fs.existsSync(newFolder)) {
	stopWith(`${newFolder} is there already`);
}

// --------------------------------------------------
// THE CHANGE

const { standardKey, snapshotKey, sourceFileName, afterText, oldText, newText } = JSON.parse(
	fs.readFileSync(changeFilePath, 'utf8'),
);
const snapshotPath = path.join('standardLib', standardKey, 'sourceFiles', snapshotKey);
const sourceText = fs.readFileSync(path.join(programFolder, snapshotPath, sourceFileName), 'utf8');

const afterPosition = sourceText.indexOf(afterText);
const oldPosition = sourceText.indexOf(oldText, afterPosition + afterText.length);
if (afterPosition === -1 || oldPosition === -1) {
	stopWith(`${sourceFileName} has no ${JSON.stringify(oldText)} after ${JSON.stringify(afterText)}`);
}
const changedText = sourceText.slice(0, oldPosition) + newText + sourceText.slice(oldPosition + oldText.length);

// --------------------------------------------------
// THE COPY

const hashText = (text) => crypto.createHash('sha256').update(text).digest('hex');

execFileSync('cp', ['-cR', programFolder, newFolder]);

const checksumFilePath = path.join(newFolder, snapshotPath, checksumFileName);
const checksumText = fs.readFileSync(checksumFilePath, 'utf8');
fs.writeFileSync(path.join(newFolder, snapshotPath, sourceFileName), changedText);
fs.writeFileSync(checksumFilePath, checksumText.replace(hashText(sourceText), hashText(changedText)));

const lineNumber = sourceText.slice(0, oldPosition).split('\n').length;
console.log(`${newFolder}: ${sourceFileName} is changed at line ${lineNumber}`);
