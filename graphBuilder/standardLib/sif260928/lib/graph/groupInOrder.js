'use strict';

// Puts things that have the same text together. Groups and their members stay in the list's order.
const groupInOrder = ({ itemList, textOf }) => {
	const groupByText = new Map();
	itemList.forEach((item) => {
		const text = textOf(item);
		if (!groupByText.has(text)) {
			groupByText.set(text, []);
		}
		groupByText.get(text).push(item);
	});
	return [...groupByText.values()];
};

module.exports = { groupInOrder };
