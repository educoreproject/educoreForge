'use strict';

// sssom-py's own reading of a mapping set, the one the SSSOM project stands behind: `sssom validate` must exit 0,
// AND `sssom parse` must keep every row. The second is not optional: sssom-py drops a mapping it cannot read
// (an unknown mapping_cardinality, say), prints a line about it, and still exits 0 from validate. Measured with
// sssom-py 0.4.21, 2026-12-17. The program is a setting ([sssom] sssomProgram).
//
//     checkWithSssomPy({ sssomProgram, sssomFilePath, rowCount }, callback)    err names the file and sssom-py's words
//         rowCount: the rows our own reader found

const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const lastWordsLength = 600;

const runProgram = ({ sssomProgram, argumentList }, callback) =>
	childProcess.execFile(sssomProgram, argumentList, { encoding: 'utf8', maxBuffer: 1 << 29 }, (runError, outputText, errorText) =>
		callback({
			exitCode: runError ? (typeof runError.code === 'number' ? runError.code : -1) : 0,
			startFault: runError && typeof runError.code !== 'number' ? `sssom could not be run (${sssomProgram}): ${runError.code || runError.message}` : '',
			lastWords: `${outputText}${errorText}`.slice(-lastWordsLength),
		}),
	);

const bodyRowCountOf = (tsvText) => tsvText.split('\n').filter((lineText) => lineText.length > 0 && !lineText.startsWith('#')).length - 1;

const checkWithSssomPy = ({ sssomProgram, sssomFilePath, rowCount }, callback) => {
	runProgram({ sssomProgram, argumentList: ['validate', sssomFilePath] }, (validateRun) => {
		if (validateRun.startFault || validateRun.exitCode !== 0) {
			callback(validateRun.startFault || `${sssomFilePath} fails sssom validate (exit ${validateRun.exitCode}): ${validateRun.lastWords}`);
			return;
		}
		const parsedFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'checkWithSssomPy-'));
		const parsedFilePath = path.join(parsedFolder, 'parsed.sssom.tsv');
		runProgram({ sssomProgram, argumentList: ['parse', sssomFilePath, '-o', parsedFilePath] }, (parseRun) => {
			const keptRowCount = fs.existsSync(parsedFilePath) ? bodyRowCountOf(fs.readFileSync(parsedFilePath, 'utf8')) : -1;
			fs.rmSync(parsedFolder, { recursive: true, force: true });
			if (parseRun.exitCode !== 0) {
				callback(`${sssomFilePath} fails sssom parse (exit ${parseRun.exitCode}): ${parseRun.lastWords}`);
				return;
			}
			callback(keptRowCount === rowCount ? '' : `sssom-py keeps ${keptRowCount} of the ${rowCount} rows of ${sssomFilePath}; it drops a row it cannot read: ${parseRun.lastWords}`);
		});
	});
};

module.exports = { checkWithSssomPy };
