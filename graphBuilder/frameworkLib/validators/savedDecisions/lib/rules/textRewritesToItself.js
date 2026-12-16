'use strict';

const { writeDecisionText } = require('../decisionText');

const shownLength = 60;

const findFirstDifference = (firstText, secondText) => {
	let index = 0;
	while (index < firstText.length && firstText[index] === secondText[index]) {
		index += 1;
	}
	return index;
};

const rule = ({ structure: { decisionText, ...parts } }) => {
	const rightText = writeDecisionText(parts);
	if (rightText === decisionText) {
		return [];
	}
	const index = findFirstDifference(decisionText, rightText);
	const detail = `It has ${decisionText.slice(index, index + shownLength)} where ${rightText.slice(index, index + shownLength)} belongs.`;
	return [{ detail, where: `character ${index + 1}` }];
};

module.exports = rule;
