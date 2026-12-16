'use strict';

// Whether the names of an object, or a list of labels, stand in order.

const { compareText } = require('./blockText/lib/lineOrder');

const isSortedWithoutRepeats = (textList) =>
	textList.every((text, index) => index === 0 || compareText(textList[index - 1], text) < 0);

// JavaScript keeps names that are whole numbers first, by size, whatever the order they came in.
// The writer can't choose their place, so it isn't asked about.
const isWholeNumberName = (name) => /^(0|[1-9][0-9]*)$/.test(name);

const hasSortedNames = (object) =>
	isSortedWithoutRepeats(Object.keys(object).filter((name) => !isWholeNumberName(name)));

const hasNamesInFieldOrder = ({ value, fieldList }) => {
	const placeList = Object.keys(value).map((name) => fieldList.findIndex(({ fieldName }) => fieldName === name));
	return placeList.every((place, index) => index === 0 || placeList[index - 1] < place);
};

module.exports = { isSortedWithoutRepeats, hasSortedNames, hasNamesInFieldOrder };
