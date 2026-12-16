'use strict';

// Puts the candidate cards in order, shows identical cards once, and numbers them from 1.

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

const isEmpty = (value) => value === null || value === undefined || `${value}` === '';

const writeFieldLineList = ({ fieldList, indent }) =>
	[...fieldList]
		.sort((left, right) => compareText(left.fieldName, right.fieldName))
		.filter(({ value }) => !isEmpty(value))
		.map(({ fieldName, value }) => {
			const valueText = typeof value === 'string' ? value : JSON.stringify(value);
			return `${indent}${fieldName}: ${valueText}`;
		});

const numberCards = ({ candidateList, indent }) => {
	const shownCardByText = new Map();

	[...candidateList]
		.sort((left, right) => compareText(left.stableId, right.stableId))
		.forEach(({ stableId, fieldList }) => {
			const fieldLineList = writeFieldLineList({ fieldList, indent });
			const shownText = fieldLineList.join('\n');
			if (shownCardByText.has(shownText)) {
				shownCardByText.get(shownText).stableIdList.push(stableId);
				return;
			}
			shownCardByText.set(shownText, { fieldList, fieldLineList, stableIdList: [stableId] });
		});

	return [...shownCardByText.values()].map((shownCard, position) => ({
		...shownCard,
		number: `${position + 1}`,
	}));
};

module.exports = { writeFieldLineList, numberCards };
