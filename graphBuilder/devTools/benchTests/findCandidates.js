'use strict';

// Searches the candidates of every element of one pair of standards and compares them with those in
// the gold's saved decisions. The order doesn't matter: the question puts the cards in order of ID.
//
//     node devTools/benchTests/findCandidates.js --source=KEY --target=KEY --databaseFilePath=PATH

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { openGoldPair, makeVectorReader } = require('./lib/goldPair');
const pluginLib = require('./lib/bridgePluginLib');

const { values } = commandLineParser.getParameters();
const [sourceKey] = values.source;
const [targetKey] = values.target;
const [databaseFilePath] = values.databaseFilePath;

const say = (text) => process.stdout.write(`${text}\n`);
say(`searches the candidates of ${sourceKey} to ${targetKey}`);

const sameMembers = (left, right) => [...left].sort().join() === [...right].sort().join();

const compareOneLink = ({ pairing, decisions, sourceBlock, targetBlock }, callback) => {
	const search = require(`../../searchLib/${pairing.searchName}/search`)({ pluginLib });
	const recordList = decisions.decisionRecordList;
	const request = {
		searchSettings: pairing.searchSettings,
		elementStableIdList: [...new Set(recordList.map(({ subjectStableId }) => subjectStableId))],
		sourceBlock,
		targetBlock,
		getVectorList: makeVectorReader({ databaseFilePath }),
	};
	const startTime = Date.now();
	search.findCandidates(request, (err, result) => {
		if (err) {
			callback(err);
			return;
		}
		const differentList = recordList.filter(
			({ subjectStableId, filteredPoolStableIdList }) =>
				!sameMembers(result.candidateListByStableId[subjectStableId], filteredPoolStableIdList),
		);
		const equalCount = recordList.length - differentList.length;
		const seconds = Math.round((Date.now() - startTime) / 1000);
		say(`${pairing.pairingName}: ${equalCount} of ${recordList.length} have the gold's candidates, ${seconds} s`);
		differentList.slice(0, 3).forEach(({ subjectStableId }) => say(`  differs: ${subjectStableId}`));
		callback('', differentList.length);
	});
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	openGoldPair({ databaseFilePath, sourceKey, targetKey }, (err, pair) => next(err, { ...args, ...pair }));
});

taskList.push((args, next) => {
	const sourceBridge = require(`../../standardLib/${sourceKey}/bridge`)({ pluginLib });
	sourceBridge.listPairings({}, (err, { pairingList }) => next(err, { ...args, pairingList }));
});

taskList.push((args, next) => {
	const { goldLinkList, pairingList, sourceBlock, targetBlock } = args;
	const compareList = new taskListPlus();
	const judgedLinkList = goldLinkList.filter(({ decisions }) => decisions && decisions.header.predicateRule);
	if (judgedLinkList.length === 0) {
		next('the gold has no judged link between these two');
		return;
	}
	judgedLinkList.forEach(({ decisions }) => {
			const pairing = pairingList.find(({ pairingName }) => pairingName === decisions.header.bridgeName);
			compareList.push((differentCount, nextLink) => {
				compareOneLink({ pairing, decisions, sourceBlock, targetBlock }, (err, count) =>
					nextLink(err, differentCount + count),
				);
			});
		});
	pipeRunner(compareList.getList(), 0, (err, differentCount) => next(err, { ...args, differentCount }));
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		process.stderr.write(`${err}\n`);
	}
	process.exitCode = err || args.differentCount > 0 ? 1 : 0;
});
