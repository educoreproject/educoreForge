'use strict';

// Asks the pairing's wording, judge and search, and the target, what they are.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const openMatchingParts = ({ callPlugin, pairing }, callback) => {
	const { targetStandardKey, questionFormName, judgeName, searchName, searchSettings } = pairing;
	const taskList = new taskListPlus();

	const ask = ({ resultName, pluginKind, pluginName, methodName, makeRequest }) =>
		taskList.push((args, next) => {
			const request = makeRequest(args);
			callPlugin({ pluginKind, pluginName, methodName, request }, (err, result) =>
				next(err, { ...args, [resultName]: result }),
			);
		});

	ask({
		resultName: 'targetFacts',
		pluginKind: 'bridge',
		pluginName: targetStandardKey,
		methodName: 'describeAsTarget',
		makeRequest: () => ({}),
	});
	ask({
		resultName: 'questionFacts',
		pluginKind: 'question',
		pluginName: questionFormName,
		methodName: 'describeQuestion',
		makeRequest: () => ({}),
	});
	ask({
		resultName: 'judgeFacts',
		pluginKind: 'judge',
		pluginName: judgeName,
		methodName: 'describeJudge',
		makeRequest: ({ targetFacts: { candidateNoun } }) => ({ questionFormName, candidateNoun }),
	});
	ask({
		resultName: 'searchFacts',
		pluginKind: 'search',
		pluginName: searchName,
		methodName: 'describeSearch',
		makeRequest: () => ({ searchSettings }),
	});

	taskList.push((args, next) => {
		const { answerFormName } = args.questionFacts;
		const { answerFormNameList } = args.judgeFacts;
		const canAnswer = answerFormNameList.includes(answerFormName);
		next(
			canAnswer
				? ''
				: `the judge ${judgeName} can't answer the wording ${questionFormName}, whose answer form is ${answerFormName}. It answers ${answerFormNameList.join(', ')}`,
			args,
		);
	});

	pipeRunner(taskList.getList(), {}, callback);
};

module.exports = { openMatchingParts };
