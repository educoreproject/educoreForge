'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const checkFileName = 'promotionCheck.json';

const toText = (content) => `${JSON.stringify(content, null, '\t')}\n`;

// The folder of one try. It is filled under refused/, and gets the graph's name only when every check has passed. So a run
// that stops halfway never takes the name.
const openResultFolder = ({ settings, newGraphName }, callback) => {
	const { promotionResultFolder } = settings.promotion;
	const namedPath = path.join(promotionResultFolder, newGraphName);
	const tryPath = path.join(promotionResultFolder, 'refused', `${newGraphName}-${new Date().toISOString().replace(/:/g, '-')}`);

	const writeFiles = ({ folderPath, fileList }, writeCallback) => {
		const taskList = new taskListPlus();

		[folderPath, ...fileList.map(({ fileName }) => path.dirname(path.join(folderPath, fileName)))].forEach((neededPath) => {
			taskList.push((args, next) => {
				fs.mkdir(neededPath, { recursive: true }, (err) => next(err ? `${moduleName}: ${err.message}` : '', args));
			});
		});
		fileList.forEach(({ fileName, text }) => {
			taskList.push((args, next) => {
				fs.writeFile(path.join(folderPath, fileName), text, (err) => next(err ? `${moduleName}: ${err.message}` : '', args));
			});
		});
		pipeRunner(taskList.getList(), {}, (err) => writeCallback(err));
	};

	const writeRoundTrip = ({ subjectKey, verdict, graphStatementByKey, rebuiltFileList }, writeCallback) => {
		const lineList = [...graphStatementByKey]
			.sort(([a], [b]) => (a < b ? -1 : 1))
			.map(([statementKey, statement]) => JSON.stringify({ statementKey, ...statement }));
		writeFiles(
			{
				folderPath: path.join(tryPath, 'roundTrip', subjectKey),
				fileList: [
					{ fileName: 'roundTripVerdict.json', text: toText(verdict) },
					{ fileName: 'graphStatements.jsonl', text: lineList.map((line) => `${line}\n`).join('') },
					...rebuiltFileList.map(({ fileName, text }) => ({ fileName: path.join('rebuiltSource', fileName), text })),
				],
			},
			writeCallback
		);
	};

	const move = ({ fromPath, toPath }, moveCallback) => {
		fs.rename(fromPath, toPath, (err) => moveCallback(err ? `${moduleName}: ${err.message}` : '', toPath));
	};

	const finish = ({ promotionCheck }, finishCallback) => {
		const text = toText(promotionCheck);
		const checkFileSha256 = crypto.createHash('sha256').update(text).digest('hex');
		const describe = (err, resultFolderPath) =>
			finishCallback(err, {
				resultFolderPath,
				checkFilePath: err ? '' : path.join(resultFolderPath, checkFileName),
				checkFileSha256,
			});

		writeFiles({ folderPath: tryPath, fileList: [{ fileName: checkFileName, text }] }, (err) => {
			if (err || !promotionCheck.passed) {
				describe(err, tryPath);
				return;
			}
			move({ fromPath: tryPath, toPath: namedPath }, describe);
		});
	};

	// The checks passed, and then the graph couldn't be given its name.
	const giveNameBack = (giveCallback) => move({ fromPath: namedPath, toPath: tryPath }, giveCallback);

	if (fs.existsSync(namedPath)) {
		callback(`${moduleName}: there is a result folder for ${newGraphName} already: ${namedPath}`);
		return;
	}
	callback('', { writeRoundTrip, finish, giveNameBack });
};

module.exports = { openResultFolder };
