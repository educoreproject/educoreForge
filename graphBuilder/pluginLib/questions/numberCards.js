'use strict';

// Puts the candidate cards in order, shows identical cards once, and numbers them from 1.
// Gives { numberedCardList, cardByNumber, stableIdListByNumber }. A question needs the last two, and
// writes its text from the first: [{ number, fieldLineList }].

const writeFieldLineList = require('./writeFieldLineList');
const toFieldObject = require('./toFieldObject');

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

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

	const shownCardList = [...shownCardByText.values()].map((shownCard, position) => ({
		...shownCard,
		number: `${position + 1}`,
	}));
	return {
		numberedCardList: shownCardList.map(({ number, fieldLineList }) => ({ number, fieldLineList })),
		cardByNumber: Object.fromEntries(
			shownCardList.map(({ number, fieldList }) => [number, toFieldObject(fieldList)]),
		),
		stableIdListByNumber: Object.fromEntries(
			shownCardList.map(({ number, stableIdList }) => [number, stableIdList]),
		),
	};
};

module.exports = numberCards;
