'use strict';

// Makes every bridge of the gold again, as bridgeOne does for one pair of standards.
//
//     node devTools/benchTests/bridgeAll.js --databaseFilePath=PATH [--extraPluginFolder=PATH]
//
// A standard that has no bridge.js yet is listed, and its bridges count as not made.

const commandLineParser = require('qtools-parse-command-line');
const { blockList: goldBlockList } = require('../gold/goldAnswerKey.json');
const { runAtMost } = require('../../frameworkLib/runAtMost');
const { bridgeAndCompare, prepareToBridge } = require('./lib/bridgeAndCompare');

const { values } = commandLineParser.getParameters();
const [databaseFilePath] = values.databaseFilePath;
const extraPluginFolderList = values.extraPluginFolder || [];

const say = (text) => process.stdout.write(`${text}\n`);

const goldPairList = [
	...new Set(
		goldBlockList
			.filter(({ blockType }) => blockType === 'relationship')
			.map(({ subject }) => {
				const [, targetKey, sourceKey] = subject.match(/^([^@]+)@.*_rel_([^@]+)@/);
				return `${sourceKey} ${targetKey}`;
			}),
	),
].map((pairText) => pairText.split(' '));

prepareToBridge({ databaseFilePath, extraPluginFolderList }, (prepareErr, bridgeParts) => {
	if (prepareErr) {
		process.stderr.write(`${prepareErr}\n`);
		process.exitCode = 1;
		return;
	}
	const { stores, listPlugins } = bridgeParts;
	const keyList = listPlugins({ pluginKind: 'bridge' });
	const isReady = (pair) => pair.every((standardKey) => keyList.includes(standardKey));
	const readyList = goldPairList.filter(isReady);
	const waitingList = goldPairList.filter((pair) => !isReady(pair));

	const remake = ([sourceKey, targetKey], callback) => {
		bridgeAndCompare({ ...bridgeParts, sourceKey, targetKey, say }, (err, isRight) => {
			if (err) {
				say(err);
			}
			callback('', !err && isRight);
		});
	};

	runAtMost({ limit: 1, itemList: readyList, worker: remake }, (err, isRightList) => {
		const wrongList = readyList.filter((pair, index) => !isRightList[index]);
		stores.close();
		say(`${readyList.length - wrongList.length} of the gold's ${goldPairList.length} pairs of standards are right`);
		wrongList.forEach(([sourceKey, targetKey]) => say(`  wrong: ${sourceKey} to ${targetKey}`));
		waitingList.forEach(([sourceKey, targetKey]) => say(`  no bridge.js yet: ${sourceKey} to ${targetKey}`));
		process.exitCode = wrongList.length + waitingList.length > 0 ? 1 : 0;
	});
});
