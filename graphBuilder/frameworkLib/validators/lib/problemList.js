'use strict';

// Collects what is wrong with a structure. Each rule's problems are counted, and the first ten kept.

const mostOfOneRule = 10;

const makeProblemCollector = () => {
	const foundByRule = new Map();

	const addProblem = ({ ruleName, message, where, count = 1 }) => {
		const found = foundByRule.get(ruleName) || { keptList: [], totalCount: 0 };
		found.totalCount += count;
		if (found.keptList.length < mostOfOneRule) {
			found.keptList.push({ ruleName, message, where });
		}
		foundByRule.set(ruleName, found);
	};

	// The count on each problem says how many of its kind there are in all.
	const getProblemList = () =>
		[...foundByRule.values()].flatMap(({ keptList, totalCount }) =>
			keptList.map((problem) => ({ ...problem, count: totalCount })),
		);

	return { addProblem, getProblemList };
};

// One text for an error: the first problem of each rule.
const describeProblems = ({ problemList }) => {
	const namedRules = new Set();
	return problemList
		.filter(({ ruleName }) => !namedRules.has(ruleName) && namedRules.add(ruleName))
		.map(({ ruleName, message, where, count }) => `${ruleName} (${count}): ${message}${where ? ` At ${where}.` : ''}`)
		.join(' ');
};

module.exports = { makeProblemCollector, describeProblems };
