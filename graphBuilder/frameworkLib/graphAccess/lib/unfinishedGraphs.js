'use strict';

// The graphs this program is making and hasn't finished, in a file that watcher.sh reads when the program
// is gone. Each is the random ID that createGraph puts in a label of the container it makes. An entry must
// be in the file before its container exists, so the writing doesn't wait its turn.

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const moduleFunction = () => {
	let unfinishedList = [];
	let listFilePath;

	const writeList = () => {
		fs.writeFileSync(listFilePath, unfinishedList.map((creationId) => `${creationId}\n`).join(''));
	};

	const startWatcher = () => {
		listFilePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'graphBuilder-')), 'unfinishedGraphs.txt');
		writeList();
		const watcherPath = path.join(__dirname, 'watcher.sh');
		spawn(watcherPath, [String(process.pid), listFilePath], { detached: true, stdio: 'ignore' }).unref();
	};

	const add = ({ creationId }) => {
		if (!listFilePath) {
			startWatcher();
		}
		unfinishedList = [...unfinishedList, creationId];
		writeList();
	};

	const remove = ({ creationId }) => {
		if (unfinishedList.includes(creationId)) {
			unfinishedList = unfinishedList.filter((oneId) => oneId !== creationId);
			writeList();
		}
	};

	return { add, remove };
};

module.exports = moduleFunction;
