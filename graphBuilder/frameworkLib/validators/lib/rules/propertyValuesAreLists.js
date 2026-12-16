'use strict';

// The field list has settled that every value is a list of texts, numbers, true or false.

const rule = ({ settings: { emptyListIsAllowed }, report }) => {
	const checkLine = ({ line, where }) => {
		if (!line.properties) {
			return;
		}
		Object.entries(line.properties).forEach(([propertyName, valueList]) => {
			const [firstValue] = valueList;
			if (valueList.some((value) => typeof value !== typeof firstValue)) {
				report({ detail: `${propertyName} mixes types.`, where });
			}
			if (valueList.length === 0 && !emptyListIsAllowed) {
				report({ detail: `${propertyName} is an empty list.`, where });
			}
		});
	};

	return { checkLine };
};

module.exports = rule;
