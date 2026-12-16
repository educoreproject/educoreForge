'use strict';

// The judge's three methods, given its settings and its way to the network.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { describeIdentity } = require('./judgeIdentity');
const { writeChoiceRequest, writeRelationRequest } = require('./writeRequest');
const { writeJudgeAnswer } = require('./writeJudgeAnswer');
const makeAskJev = require('./askJev');
const makePricer = require('./priceCalls');

const makeJudge = ({ settings, postJson, waitMilliseconds, environment }) => {
	const { connection } = settings;
	const pricer = makePricer({ settings });
	const { askJev } = makeAskJev({ connection, pricer, postJson, waitMilliseconds, environment });

	// --------------------------------------------------
	// WHO IT IS

	const describeJudge = ({ questionFormName, candidateNoun }, callback) => {
		const { judgeKind, judgeSettings, model } = describeIdentity({
			settings,
			questionFormName,
			candidateNoun,
		});
		callback('', {
			model,
			judgeKind,
			judgeSettings,
			mappingSource: `bridge-${settings.judgeName}`,
			answerFormNameList: ['matching'],
			maxConcurrency: connection.maxConcurrency,
		});
	};

	// --------------------------------------------------
	// WHAT A QUESTION COULD COST

	const estimateCost = ({ question }, callback) => {
		const choiceDollars = pricer.mostDollarsFor(writeChoiceRequest({ settings, question }));
		const relationDollarsList = Object.keys(question.cardByNumber).map((choice) =>
			pricer.mostDollarsFor(writeRelationRequest({ settings, question, choice })),
		);
		const callDollars = choiceDollars + Math.max(...relationDollarsList);
		callback('', { mostDollars: callDollars * connection.maxAttempts });
	};

	// --------------------------------------------------
	// ASKING

	const ask = ({ question }, callback) => {
		const callList = [];
		const taskList = new taskListPlus();

		taskList.push((args, next) => {
			const request = writeChoiceRequest({ settings, question });
			askJev({ request, callList }, (err, choiceReply) => next(err, { ...args, choiceReply }));
		});

		taskList.push((args, next) => {
			const { choice } = args.choiceReply;
			if (choice === 'NONE') {
				next('', { ...args, relationReply: null });
				return;
			}
			const request = writeRelationRequest({ settings, question, choice });
			askJev({ request, callList }, (err, relationReply) => next(err, { ...args, relationReply }));
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(err, { callList });
				return;
			}
			const { choiceReply, relationReply } = args;
			const judgeAnswer = writeJudgeAnswer({ settings, question, choiceReply, relationReply });
			callback('', { judgeAnswer, callList });
		});
	};

	return { describeJudge, estimateCost, ask };
};

module.exports = { makeJudge };
