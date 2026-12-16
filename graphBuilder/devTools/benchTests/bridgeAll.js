'use strict';

// Makes every bridge of the gold again, as bridgeOne does for one pair of standards.
//
//     node devTools/benchTests/bridgeAll.js --databaseFilePath=PATH
//
// A standard that has no bridge.js yet is listed, and its bridges count as not made.

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { blockList: goldBlockList } = require('../gold/goldAnswerKey.json');
const { bridgeAndCompare, prepareToBridge } = require('./lib/bridgeAndCompare');

const { values } = commandLineParser.getParameters();
const [databaseFilePath] = values.databaseFilePath;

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

prepareToBridge({ databaseFilePath }, (prepareErr, bridgeParts) => {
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

	const taskList = new taskListPlus();
	readyList.forEach(([sourceKey, targetKey]) => {
		taskList.push((wrongList, next) => {
			bridgeAndCompare({ ...bridgeParts, sourceKey, targetKey, say }, (err, isRight) => {
				if (err) {
					say(err);
				}
				next('', err || !isRight ? [...wrongList, `${sourceKey} to ${targetKey}`] : wrongList);
			});
		});
	});

	pipeRunner(taskList.getList(), [], (err, wrongList) => {
		stores.close();
		say(`${readyList.length - wrongList.length} of the gold's ${goldPairList.length} pairs of standards are right`);
		wrongList.forEach((pairText) => say(`  wrong: ${pairText}`));
		waitingList.forEach(([sourceKey, targetKey]) => say(`  no bridge.js yet: ${sourceKey} to ${targetKey}`));
		process.exitCode = wrongList.length + waitingList.length > 0 ? 1 : 0;
	});
});
