'use strict';

// For the validators' tests: damage one right thing in one way, and see which rules speak up.

const { checkEqual, checkTrue } = require('../../../test/testKit');

const findRuleNames = ({ validate, request }) => {
	let ruleNameList;
	validate(request, (err, result) => {
		ruleNameList = err || [...new Set(result.problemList.map(({ ruleName }) => ruleName))];
	});
	return ruleNameList;
};

// Each damage is { ruleName, what, request }: that rule and no other must find it.
const checkDamages = ({ validate, rightRequest, damageList }) => {
	checkEqual('the right one passes', findRuleNames({ validate, request: rightRequest }), []);
	damageList.forEach(({ ruleName, what = '', request }) =>
		checkEqual(`${ruleName} ${what}`, findRuleNames({ validate, request }), [ruleName]),
	);
};

const checkEveryRuleIsTried = ({ ruleList, damageList }) => {
	const triedNames = new Set(damageList.map(({ ruleName }) => ruleName));
	ruleList
		.map(({ ruleName }) => ruleName)
		.forEach((ruleName) => checkTrue(`there is a damage for ${ruleName}`, triedNames.has(ruleName)));
};

// --------------------------------------------------
// BLOCKS: DAMAGED LINE BY LINE
// damageLines gets the parsed lines and changes them, or returns other ones.

const makeBlockDamager = ({ block }) => {
	const readLines = () => block.blockBuffer.toString().split('\n').slice(0, -1).map((lineText) => JSON.parse(lineText));

	const damageLines = (damage) => {
		const lineList = readLines();
		const damagedList = damage(lineList) || lineList;
		return { blockBuffer: Buffer.from(damagedList.map((line) => `${JSON.stringify(line)}\n`).join('')) };
	};
	const damageText = (damage) => ({ blockBuffer: Buffer.from(damage(block.blockBuffer.toString())) });

	return { damageLines, damageText };
};

const swap = (list, firstIndex, secondIndex) => {
	const [first, second] = [list[firstIndex], list[secondIndex]];
	list[firstIndex] = second;
	list[secondIndex] = first;
};

module.exports = { findRuleNames, checkDamages, checkEveryRuleIsTried, makeBlockDamager, swap };
