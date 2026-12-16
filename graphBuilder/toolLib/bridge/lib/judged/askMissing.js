'use strict';

// Buys the answers that aren't saved yet, a few at a time and never past the spend limit. Each is
// saved, with its cost, before anything uses it. A run that stops here goes on from here next time.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { runAtMost } = require('../../../../frameworkLib/runAtMost');
const { sortCalls, sumDollars } = require('./recordCalls');

const namedInErrorCount = 3;

const askMissing = (
	{ callPlugin, stores, spendGuard, pairing, judgeFacts, generation, missingQuestionList, recipeName },
	callback,
) => {
	const { judgeName, pairingName } = pairing;
	const { model, maxConcurrency } = judgeFacts;
	const { xLog } = process.global;
	const callJudge = ({ methodName, question }, whenAnswered) =>
		callPlugin({ pluginKind: 'judge', pluginName: judgeName, methodName, request: { question } }, whenAnswered);

	let savedCount = 0;
	let dollars = 0;

	// --------------------------------------------------
	// SAVE WHAT CAME OF ONE QUESTION

	const saveCall = (paidCall, whenSaved) => {
		if (!paidCall) {
			whenSaved('');
			return;
		}
		stores.savePaidCall({ paidCall }, whenSaved);
	};

	const saveRefused = ({ question, callList, refusedText }, whenSaved) => {
		const { promptHash } = question;
		const { answeredCall, unknownCall } = sortCalls({
			callList,
			outcome: 'refused',
			promptHash,
			refusedText,
			recipeName,
		});
		saveCall(answeredCall, (err) => {
			if (err) {
				whenSaved(err);
				return;
			}
			saveCall(unknownCall, whenSaved);
		});
	};

	const saveAnswer = ({ question, callList, judgeAnswer }, whenSaved) => {
		const { promptHash, rendererVersion } = question;
		const { answeredCall, unknownCall } = sortCalls({
			callList,
			outcome: 'saved',
			promptHash,
			refusedText: null,
			recipeName,
		});
		const answerToSave = {
			promptHash,
			model,
			rendererVersion,
			judgeAnswer,
			generation,
			paidCall: answeredCall,
		};
		stores.saveJudgeAnswer(answerToSave, (err, saved) => {
			if (err) {
				whenSaved(err);
				return;
			}
			savedCount += 1;
			saveCall(unknownCall, (callErr) => whenSaved(callErr, saved.judgeAnswer));
		});
	};

	// --------------------------------------------------
	// ASK ONE

	const findFault = ({ err, question, judgeAnswer }) => {
		if (err) {
			return err;
		}
		const { choice } = judgeAnswer;
		const isOffered = choice === 'NONE' || question.stableIdListByNumber[choice] !== undefined;
		return isOffered ? '' : `the judge chose ${choice}, which was not offered`;
	};

	const askOne = ({ question, subjectStableId, mostDollars }, whenAsked) => {
		if (!spendGuard.reserve({ mostDollars })) {
			whenAsked('the spend limit is reached');
			return;
		}
		callJudge({ methodName: 'ask', question }, (err, result) => {
			const { callList = [], judgeAnswer } = result || {};
			spendGuard.settle({ mostDollars, dollars: sumDollars(callList) });
			dollars += sumDollars(callList);

			const fault = findFault({ err, question, judgeAnswer });
			if (fault) {
				const refusedText = judgeAnswer ? JSON.stringify(judgeAnswer) : fault;
				saveRefused({ question, callList, refusedText }, (saveErr) =>
					whenAsked([`${subjectStableId}: ${fault}`, saveErr].filter(Boolean).join('; and ')),
				);
				return;
			}
			saveAnswer({ question, callList, judgeAnswer }, whenAsked);
		});
	};

	// --------------------------------------------------
	// ALL OF THEM

	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		const worker = (missing, whenEstimated) =>
			callJudge({ methodName: 'estimateCost', question: missing.question }, (err, estimate) =>
				whenEstimated(err, { ...missing, ...estimate }),
			);
		runAtMost({ limit: 1, itemList: missingQuestionList, worker }, (err, estimatedList) =>
			next(err, { ...args, estimatedList }),
		);
	});

	taskList.push((args, next) => {
		const { estimatedList } = args;
		const missingText = `${pairingName}: ${estimatedList.length} questions have no saved answer. They would cost at most $${sumMost(estimatedList).toFixed(4)}`;
		if (spendGuard.getTotals().spendLimit === 0) {
			const firstText = estimatedList
				.slice(0, namedInErrorCount)
				.map(({ subjectStableId }) => subjectStableId)
				.join(', ');
			next(`${missingText}, and the spend limit is 0. The first are ${firstText}`);
			return;
		}
		xLog.status(missingText);
		next('', args);
	});

	taskList.push((args, next) => {
		const { estimatedList } = args;
		runAtMost({ limit: maxConcurrency, itemList: estimatedList, worker: askOne }, (err, answerList) => {
			const leftText = `${pairingName}: ${estimatedList.length - savedCount} questions are left, ${savedCount} were answered and saved`;
			next(err && `${err}. ${leftText}`, { ...args, answerList });
		});
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', {
			boughtAnswerByPromptHash: new Map(
				args.estimatedList.map(({ question }, index) => [question.promptHash, args.answerList[index]]),
			),
			askedCount: savedCount,
			dollars,
		});
	});
};

const sumMost = (estimatedList) => estimatedList.reduce((sum, { mostDollars }) => sum + mostDollars, 0);

module.exports = { askMissing };
