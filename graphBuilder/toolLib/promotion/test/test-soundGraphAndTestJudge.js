'use strict';

const soundGraph = require('../lib/checks/soundGraph');
const testJudge = require('../lib/checks/testJudge');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

// Both answer at once here, because what they ask does.
const reasonsOf = (check, request) => {
	let reasonList;
	check(request, (err, answer) => {
		reasonList = answer.reasonList;
	});
	return reasonList;
};

// --------------------------------------------------
// A SOUND GRAPH

const askSound = ({ problemList = [], verdict = 'pass' }) =>
	reasonsOf(soundGraph, {
		graphFacts: { forgeCensus: { verdict, detail: 'the numbers differ' } },
		validateGraph: (request, callback) => callback('', { problemList }),
	});

checkEqual('nothing wrong', askSound({}), []);
checkEqual('links left out are another check', askSound({ verdict: 'passWithAllowedLoss' }), []);
checkEqual('a count that failed', askSound({ verdict: 'fail' }), ["replay's count failed: the numbers differ"]);
checkEqual('a rule that is broken', askSound({ problemList: [{ ruleName: 'r', message: 'm', count: 4, exampleList: ['a', 'b', 'c', 'd'] }] }), [
	'r: m: 4, such as a, b, c',
]);

// --------------------------------------------------
// A TEST JUDGE

const askJudge = (row) =>
	reasonsOf(testJudge, { graphHandle: { runQuery: (request, callback) => callback('', { rowList: [row] }) } });

checkEqual('no link of a test judge', askJudge({ linkCount: 0, shownLinkList: [] }), []);
checkIncludes('one link', askJudge({ linkCount: 1, shownLinkList: ['a CLOSE_MATCH b'] }), "1 links are a test judge's: a CLOSE_MATCH b");

finish();
