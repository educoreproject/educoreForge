'use strict';

// Buys the answers that aren't saved yet, a few at a time and never past the spend limit. Each is
// saved, with its cost, before anything uses it. A run that stops here goes on from here next time.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { nameForPeople } = require('../../../../frameworkLib/choosePairings');
const { runAtMost } = require('../../../../frameworkLib/runAtMost');
const { checkAnswer } = require('./checkAnswer');
const { sortCalls, sumDollars } = require('./recordCalls');

const namedInErrorCount = 3;

const askMissing = (
	{ callPlugin, stores, spendGuard, pairing, judgeFacts, generation, answerForm, missingQuestionList, recipeName },
	callback,
) => {
	const { judgeName } = pairing;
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

	// Nothing that was paid for goes unrecorded: the error holds the answer, and its cost gets a row.
	const refuseAnswer = ({ question, subjectStableId, callList, judgeAnswer, fault }, whenRefused) => {
		const answerText = judgeAnswer ? JSON.stringify(judgeAnswer) : '';
		const message = `${subjectStableId}: ${fault}${answerText && `. The answer was ${answerText}`}`;
		saveRefused({ question, callList, refusedText: answerText || fault }, (saveErr) => {
			if (saveErr) {
				// Several answers may be open now, and the run's error names only one of them.
				xLog.status(`NOT SAVED: ${message}`);
			}
			whenRefused([message, saveErr].filter(Boolean).join('; and '));
		});
	};

	const saveAnswer = (answerFacts, whenSaved) => {
		const { question, callList, judgeAnswer } = answerFacts;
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
				refuseAnswer({ ...answerFacts, fault: err }, whenSaved);
				return;
			}
			savedCount += 1;
			saveCall(unknownCall, (callErr) => whenSaved(callErr, saved.judgeAnswer));
		});
	};

	// --------------------------------------------------
	// ASK ONE

	const askOne = ({ question, subjectStableId, mostDollars }, whenAsked) => {
		if (!spendGuard.reserve({ mostDollars })) {
			whenAsked('the spend limit is reached');
			return;
		}
		callJudge({ methodName: 'ask', question }, (err, result) => {
			const { callList = [], judgeAnswer } = result || {};
			spendGuard.settle({ mostDollars, dollars: sumDollars(callList) });
			dollars += sumDollars(callList);

			const answerFacts = { question, subjectStableId, callList, judgeAnswer };
			// A free judge may have called nobody. One that can cost money must say what it paid.
			const costIsUnsaid = callList.length === 0 && mostDollars > 0;
			const askFault = err || (costIsUnsaid && `the judge ${judgeName} answered, and lists no call`);
			if (askFault) {
				refuseAnswer({ ...answerFacts, fault: askFault }, whenAsked);
				return;
			}
			// A saved answer is never changed or deleted, so a wrong one must not be saved.
			checkAnswer({ question, model, judgeAnswer, answerForm }, (fault) => {
				if (fault) {
					refuseAnswer({ ...answerFacts, fault }, whenAsked);
					return;
				}
				saveAnswer(answerFacts, whenAsked);
			});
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
		const mostDollars = sumMost(estimatedList);
		const missingText = `${estimatedList.length} questions have no saved answer. They would cost at most $${mostDollars.toFixed(4)}`;
		// A judge that costs nothing may be asked all the same.
		if (spendGuard.getTotals().spendLimit === 0 && mostDollars > 0) {
			const firstText = estimatedList
				.slice(0, namedInErrorCount)
				.map(({ subjectStableId }) => subjectStableId)
				.join(', ');
			next(`${missingText}, and the spend limit is 0. The first are ${firstText}`);
			return;
		}
		xLog.status(`${nameForPeople(pairing)}: ${missingText}`);
		next('', args);
	});

	taskList.push((args, next) => {
		const { estimatedList } = args;
		runAtMost({ limit: maxConcurrency, itemList: estimatedList, worker: askOne }, (err, answerList) => {
			const leftText = `${estimatedList.length - savedCount} questions are left, ${savedCount} were answered and saved`;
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
