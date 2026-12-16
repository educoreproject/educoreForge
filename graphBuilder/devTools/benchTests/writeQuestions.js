'use strict';

// Writes every question of one pair of standards and compares it with the gold's.
// The candidate cards are taken from the gold's saved decisions, so no search is involved.
//
//     node devTools/benchTests/writeQuestions.js --source=KEY --target=KEY --databaseFilePath=PATH

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { openGoldPair } = require('./lib/goldPair');
const pluginLib = { makeListedBridge: require('../../pluginLib/bridge/makeListedBridge') };

const { values } = commandLineParser.getParameters();
const [sourceKey] = values.source;
const [targetKey] = values.target;
const [databaseFilePath] = values.databaseFilePath;

const sourceBridge = require(`../../standardLib/${sourceKey}/bridge`)({ pluginLib });
const targetBridge = require(`../../standardLib/${targetKey}/bridge`)({ pluginLib });

const say = (text) => process.stdout.write(`${text}\n`);
say(`writes the questions of ${sourceKey} to ${targetKey} again, with the gold's candidates`);

const describeRecord = ({ pairing, record, sourceBlock, targetBlock }, callback) => {
	const contextName = record.judgmentPartitionLabel || null;
	const subjectRequest = {
		pairing,
		side: 'subject',
		elementList: [{ stableId: record.subjectStableId, contextName }],
		block: sourceBlock,
	};
	const candidateRequest = {
		pairing,
		side: 'candidate',
		elementList: record.filteredPoolStableIdList.map((stableId) => ({ stableId, contextName: null })),
		block: targetBlock,
	};
	sourceBridge.describeElements(subjectRequest, (subjectErr, subjectResult) => {
		targetBridge.describeElements(candidateRequest, (candidateErr, candidateResult) => {
			callback(subjectErr || candidateErr, {
				subject: subjectResult.descriptionList[0],
				candidateList: candidateResult.descriptionList,
				guidanceList: pairing.guidanceList,
			});
		});
	});
};

const compareOneLink = ({ pairing, decisions, sourceBlock, targetBlock }, callback) => {
	const wording = require(`../../questionLib/${pairing.questionFormName}/question`)({ pluginLib });
	const judgedRecordList = decisions.decisionRecordList.filter(({ judge }) => judge);
	const differentList = [];

	judgedRecordList.forEach((record) => {
		describeRecord({ pairing, record, sourceBlock, targetBlock }, (err, request) => {
			wording.writeQuestion(request, (questionErr, { question }) => {
				if (question.promptHash !== record.judge.promptHash) {
					differentList.push({ record, question });
				}
			});
		});
	});

	const equalCount = judgedRecordList.length - differentList.length;
	say(`${pairing.pairingName}: ${equalCount} of ${judgedRecordList.length} questions are the gold's`);
	if (differentList.length > 0) {
		say(`the first that differs is ${differentList[0].record.subjectStableId}:`);
		say(differentList[0].question.userPrompt.slice(0, 2000));
	}
	callback('', differentList.length);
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
	let differentCount = 0;
	const judgedLinkList = goldLinkList.filter(({ decisions }) => decisions.header.predicateRule);
	judgedLinkList.forEach(({ decisions }) => {
		const pairing = pairingList.find(({ pairingName }) => pairingName === decisions.header.bridgeName);
		compareOneLink({ pairing, decisions, sourceBlock, targetBlock }, (err, count) => {
			differentCount += count;
		});
	});
	next(judgedLinkList.length === 0 ? 'the gold has no judged link between these two' : '', {
		...args,
		differentCount,
	});
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err) {
		process.stderr.write(`${err}\n`);
	}
	process.exitCode = err || args.differentCount > 0 ? 1 : 0;
});
