'use strict';

// For each value, the one node whose property holds it. Two such nodes are an error.

const findByProperty = ({ block, propertyName, valueList }) => {
	const stableIdByValue = new Map(valueList.map((value) => [value, null]));
	const errorList = [];

	block.nodeByStableId.forEach((node) => {
		const value = node.propertyByName[propertyName];
		if (!stableIdByValue.has(value)) {
			return;
		}
		const earlierStableId = stableIdByValue.get(value);
		if (earlierStableId !== null) {
			errorList.push(`${propertyName} '${value}' is on both ${earlierStableId} and ${node.stableId}`);
			return;
		}
		stableIdByValue.set(value, node.stableId);
	});

	return {
		error: errorList.join('; '),
		stableIdList: valueList.map((value) => stableIdByValue.get(value)),
	};
};

module.exports = findByProperty;
