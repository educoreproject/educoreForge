'use strict';

// The graphs this program is making and hasn't finished, in a file that watcher.sh reads when the program
// is gone. A name must be in the file before its container exists, so the writing doesn't wait its turn.

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const moduleFunction = () => {
	let unfinishedList = [];
	let listFilePath;

	const writeList = () => {
		const lineList = unfinishedList.map(({ graphName, createdAt }) => `${graphName} ${createdAt}\n`);
		fs.writeFileSync(listFilePath, lineList.join(''));
	};

	const startWatcher = () => {
		listFilePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'graphBuilder-')), 'unfinishedGraphs.txt');
		writeList();
		const watcherPath = path.join(__dirname, 'watcher.sh');
		spawn(watcherPath, [String(process.pid), listFilePath], { detached: true, stdio: 'ignore' }).unref();
	};

	const add = ({ graphName, createdAt }) => {
		if (!listFilePath) {
			startWatcher();
		}
		unfinishedList = [...unfinishedList, { graphName, createdAt }];
		writeList();
	};

	const removeWhere = (isRemoved) => {
		if (unfinishedList.some(isRemoved)) {
			unfinishedList = unfinishedList.filter((oneGraph) => !isRemoved(oneGraph));
			writeList();
		}
	};

	// a try that made nothing. The graph that has its name may be ours too, and stays on the list
	const removeTry = ({ graphName, createdAt }) =>
		removeWhere((oneGraph) => oneGraph.graphName === graphName && oneGraph.createdAt === createdAt);

	const removeGraph = ({ graphName }) => removeWhere((oneGraph) => oneGraph.graphName === graphName);

	return { add, removeTry, removeGraph };
};

module.exports = moduleFunction;
