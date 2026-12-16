'use strict';

// What the calls of one question cost, as rows for the table of paid calls.

const addUp = (callList, fieldName) => callList.reduce((sum, call) => sum + call[fieldName], 0);

const makePaidCall = ({ callList, outcome, promptHash, refusedText, recipeName }) => ({
	callKind: 'judge',
	provider: callList[0].provider,
	model: callList[0].model,
	inputTokens: addUp(callList, 'inputTokens'),
	outputTokens: addUp(callList, 'outputTokens'),
	dollars: addUp(callList, 'dollars'),
	outcome,
	requestHash: promptHash,
	itemCount: 1,
	refusedText,
	recipeName,
});

// The calls that brought the answer make one row. A call that got no reply, and may have been charged,
// makes another.
const sortCalls = ({ callList, ...callFacts }) => {
	const answeredList = callList.filter(({ outcome }) => outcome === 'answered');
	const unknownList = callList.filter(({ outcome }) => outcome === 'unknown');
	const makeRow = ({ list, ...rest }) =>
		list.length === 0 ? null : makePaidCall({ callList: list, ...callFacts, ...rest });
	return {
		answeredCall: makeRow({ list: answeredList }),
		unknownCall: makeRow({ list: unknownList, outcome: 'unknown', refusedText: null }),
	};
};

module.exports = { sortCalls, sumDollars: (callList) => addUp(callList, 'dollars') };
