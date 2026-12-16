'use strict';

const rule = ({ structure: { choice, category, predicate, chosenStableId } }) => {
	const saysNoneList = [choice === 'NONE', category === 'none', predicate === 'none', chosenStableId === null];
	const allAgree = saysNoneList.every((saysNone) => saysNone === saysNoneList[0]);
	const detail = `Here choice is ${choice}, category ${category}, predicate ${predicate} and chosenStableId ${chosenStableId}.`;
	return allAgree ? [] : [{ detail, where: 'choice' }];
};

module.exports = rule;
