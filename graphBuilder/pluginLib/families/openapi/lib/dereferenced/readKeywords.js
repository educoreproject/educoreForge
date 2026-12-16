'use strict';

const { keywordTableByPosition } = require('./dereferencedKeywords.json');

const isEmpty = (keywordValue) => keywordValue === '' || (Array.isArray(keywordValue) && keywordValue.length === 0);

// What one shape carries by itself. Its parts (properties, items, branches, enums) are read by the modules that call this.
const makeReadKeywords = ({ emptyValueKeywordList }) => {
	const readKeyword = ({ keywordName, keywordValue, position, place }) => {
		const keywordRow = keywordTableByPosition[position][keywordName];
		if (!keywordRow) {
			return { faultList: [`${place}: the keyword ${keywordName} has no rule at the position '${position}'`] };
		}
		if (isEmpty(keywordValue)) {
			const isExpected = emptyValueKeywordList.includes(keywordName);
			return isExpected ? {} : { faultList: [`${place}/${keywordName}: it is empty, and the profile doesn't expect that`] };
		}
		if (keywordRow.carriage === 'readElsewhere') {
			return {};
		}
		if (keywordRow.carriage === 'jsonText') {
			return { carriedProperties: { [keywordRow.propertyName]: JSON.stringify(keywordValue) } };
		}
		return keywordRow.valueKindList.includes(typeof keywordValue)
			? { carriedProperties: { [keywordRow.propertyName]: keywordValue } }
			: { faultList: [`${place}/${keywordName}: ${JSON.stringify(keywordValue)} is not what this keyword may hold`] };
	};

	const readKeywords = ({ shape, position, place }) =>
		Object.keys(shape).map((keywordName) =>
			readKeyword({ keywordName, keywordValue: shape[keywordName], position, place })
		);

	// A copy of a component, and an object with a node of its own, leave only their description to the place they stand in.
	const readDescription = ({ shape: { description }, position, place }) =>
		description === undefined ? [] : readKeywords({ shape: { description }, position, place });

	return { readKeywords, readDescription };
};

module.exports = makeReadKeywords;
