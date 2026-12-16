'use strict';

// Links that a judge chooses: for each element the candidates are searched, a question is written,
// and its answer is looked up, or bought.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { describeGeneration } = require('../generation');
const { openMatchingParts } = require('../judged/openMatchingParts');
const { describeBothSides } = require('../judged/describeBothSides');
const { writeQuestions } = require('../judged/writeQuestions');
const { findSavedAnswers } = require('../judged/findSavedAnswers');
const { readAnswerForm } = require('../judged/readAnswerForm');
const { askMissing } = require('../judged/askMissing');
const { makeJudgedRecord, makeRecordWithoutCandidate } = require('../judged/makeJudgedRecord');

const findJudgedLinks = ({ stores, callPlugin, spendGuard, settings, pairing, pair, recipeName }, callback) => {
	const { source, target } = pair;
	const taskList = new taskListPlus();

	// Each step's result is added to what the steps before it made.
	const addResult = (args, next) => (err, result) => next(err, { ...args, ...result });

	taskList.push((args, next) => openMatchingParts({ callPlugin, pairing }, addResult(args, next)));

	taskList.push((args, next) => {
		const { answerFormName } = args.questionFacts;
		const { extraPluginFolderList } = settings.plugins;
		readAnswerForm({ answerFormName, extraPluginFolderList }, addResult(args, next));
	});

	taskList.push((args, next) => {
		const request = { pairing, sourceBlock: source.block };
		const call = { pluginKind: 'bridge', pluginName: source.standardKey, methodName: 'chooseSubjects', request };
		callPlugin(call, addResult(args, next));
	});

	taskList.push((args, next) => {
		const request = {
			searchSettings: pairing.searchSettings,
			elementStableIdList: [...new Set(args.subjectList.map(({ stableId }) => stableId))],
			sourceBlock: source.block,
			targetBlock: target.block,
			getVectorList: stores.getVectorList,
		};
		const call = { pluginKind: 'search', pluginName: pairing.searchName, methodName: 'findCandidates', request };
		callPlugin(call, addResult(args, next));
	});

	taskList.push((args, next) => {
		const { subjectList, candidateListByStableId } = args;
		const cardStableIdList = [...new Set(Object.values(candidateListByStableId).flat())];
		describeBothSides({ callPlugin, pairing, pair, subjectList, cardStableIdList }, addResult(args, next));
	});

	taskList.push((args, next) => {
		const { forbiddenPatternList } = args.targetFacts;
		writeQuestions({ ...args, callPlugin, pairing, forbiddenPatternList }, addResult(args, next));
	});

	taskList.push((args, next) => {
		const { askedSubjectList, judgeFacts, answerForm } = args;
		findSavedAnswers({ stores, askedSubjectList, model: judgeFacts.model, answerForm }, addResult(args, next));
	});

	taskList.push((args, next) => {
		const { missingQuestionList, judgeFacts, questionFacts, answerForm } = args;
		if (missingQuestionList.length === 0) {
			next('', { ...args, boughtAnswerByPromptHash: new Map(), askedCount: 0, dollars: 0 });
			return;
		}
		const { generation } = describeGeneration({ pairing, rendererVersion: questionFacts.rendererVersion });
		askMissing(
			{
				callPlugin,
				stores,
				spendGuard,
				pairing,
				judgeFacts,
				generation,
				answerForm,
				missingQuestionList,
				recipeName,
			},
			addResult(args, next),
		);
	});

	taskList.push((args, next) => {
		const { askedSubjectList, answerByPromptHash, boughtAnswerByPromptHash, judgeFacts, searchFacts } = args;
		const answers = new Map([...answerByPromptHash, ...boughtAnswerByPromptHash]);
		const decisionRecordList = askedSubjectList.map(({ subjectEntry, candidateStableIdList, question }) =>
			question
				? makeJudgedRecord({
						subjectEntry,
						candidateStableIdList,
						question,
						judgeAnswer: answers.get(question.promptHash),
						judgeKind: judgeFacts.judgeKind,
						mappingMethod: searchFacts.mappingMethod,
						pairing,
					})
				: makeRecordWithoutCandidate({ subjectEntry, pairing }),
		);
		next('', { ...args, decisionRecordList });
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const { decisionRecordList, answerByPromptHash, askedCount, dollars, judgeFacts, questionFacts } = args;
		callback('', {
			decisionRecordList,
			linkFacts: {
				producer: 'inferred',
				matchBasis: pairing.matchBasis,
				mappingSource: judgeFacts.mappingSource,
				rendererVersion: questionFacts.rendererVersion,
				judgeKind: judgeFacts.judgeKind,
				judgeSettings: judgeFacts.judgeSettings,
			},
			answerCounts: { savedAnswerCount: answerByPromptHash.size, askedCount, dollars },
		});
	});
};

module.exports = { findJudgedLinks };
