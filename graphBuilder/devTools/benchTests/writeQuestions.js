'use strict';

// Writes every question of one pair of standards and compares it with the gold's.
// The candidate cards are taken from the gold's saved decisions, so no search is involved.
//
//     node devTools/benchTests/writeQuestions.js --source=KEY --target=KEY --databaseFilePath=PATH

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { runAtMost } = require('../../frameworkLib/runAtMost');
const { openGoldPair } = require('./lib/goldPair');
const pluginLib = require('./lib/bridgePluginLib');

const { values } = commandLineParser.getParameters();
const [sourceKey] = values.source;
const [targetKey] = values.target;
const [databaseFilePath] = values.databaseFilePath;

const sourceBridge = require(`../../standardLib/${sourceKey}/bridge`)({ pluginLib });
const targetBridge = require(`../../standardLib/${targetKey}/bridge`)({ pluginLib });

const say = (text) => process.stdout.write(`${text}\n`);
say(`writes the questions of ${sourceKey} to ${targetKey} again, with the gold's candidates`);

// --------------------------------------------------
// WRITE ONE SAVED RECORD'S QUESTION AGAIN

const compareOneRecord = ({ pairing, wording, record, sourceBlock, targetBlock }, callback) => {
	const recordTaskList = new taskListPlus();

	recordTaskList.push((args, next) => {
		const request = {
			pairing,
			side: 'subject',
			elementList: [
				{ stableId: record.subjectStableId, contextName: record.judgmentPartitionLabel || null },
			],
			block: sourceBlock,
		};
		sourceBridge.describeElements(request, (err, result) =>
			next(err, err ? args : { ...args, subject: result.descriptionList[0] }),
		);
	});

	recordTaskList.push((args, next) => {
		const request = {
			pairing,
			side: 'candidate',
			elementList: record.filteredPoolStableIdList.map((stableId) => ({ stableId, contextName: null })),
			block: targetBlock,
		};
		targetBridge.describeElements(request, (err, result) =>
			next(err, err ? args : { ...args, candidateList: result.descriptionList }),
		);
	});

	recordTaskList.push(({ subject, candidateList }, next) => {
		const { guidanceList } = pairing;
		wording.writeQuestion({ subject, candidateList, guidanceList }, next);
	});

	pipeRunner(recordTaskList.getList(), {}, (err, result) => {
		if (err) {
			callback(`${record.subjectStableId}: ${err}`);
			return;
		}
		const { question } = result;
		callback('', { record, question, isEqual: question.promptHash === record.judge.promptHash });
	});
};

// --------------------------------------------------
// COMPARE ONE LINK'S QUESTIONS

const compareOneLink = ({ pairing, decisions, sourceBlock, targetBlock }, callback) => {
	const wording = require(`../../questionLib/${pairing.questionFormName}/question`)({ pluginLib });
	const judgedRecordList = decisions.decisionRecordList.filter(({ judge }) => judge);
	const worker = (record, whenCompared) =>
		compareOneRecord({ pairing, wording, record, sourceBlock, targetBlock }, whenCompared);

	runAtMost({ limit: 1, itemList: judgedRecordList, worker }, (err, comparisonList) => {
		if (err) {
			callback(err);
			return;
		}
		const differentList = comparisonList.filter(({ isEqual }) => !isEqual);
		const equalCount = comparisonList.filter(({ isEqual }) => isEqual).length;
		say(`${pairing.pairingName}: ${equalCount} of ${judgedRecordList.length} questions are the gold's`);
		if (differentList.length > 0) {
			say(`the first that differs is ${differentList[0].record.subjectStableId}:`);
			say(differentList[0].question.userPrompt.slice(0, 2000));
		}
		callback('', differentList.length);
	});
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	openGoldPair({ databaseFilePath, sourceKey, targetKey }, (err, pair) => next(err, { ...args, ...pair }));
});

taskList.push((args, next) => {
	sourceBridge.listPairings({}, (err, { pairingList }) => next(err, { ...args, pairingList }));
});

taskList.push((args, next) => {
	const { goldLinkList, pairingList, sourceBlock, targetBlock } = args;
	const judgedLinkList = goldLinkList.filter(({ decisions }) => decisions && decisions.header.predicateRule);
	if (judgedLinkList.length === 0) {
		next('the gold has no judged link between these two');
		return;
	}
	const worker = ({ decisions }, whenCompared) => {
		const pairing = pairingList.find(({ pairingName }) => pairingName === decisions.header.bridgeName);
		compareOneLink({ pairing, decisions, sourceBlock, targetBlock }, whenCompared);
	};
	runAtMost({ limit: 1, itemList: judgedLinkList, worker }, (err, differentCountList) =>
		next(err, { ...args, differentCount: differentCountList.reduce((sum, count) => sum + count, 0) }),
	);
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		process.stderr.write(`${err}\n`);
	}
	process.exitCode = err || args.differentCount > 0 ? 1 : 0;
});
