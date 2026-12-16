'use strict';

const rule = ({ settings: { requiredLabelList }, report }) => {
	const checkLine = ({ line, where }) => {
		if (line.kind !== 'node') {
			return;
		}
		const missingList = requiredLabelList.filter((label) => !line.labels.includes(label));
		if (missingList.length > 0) {
			report({ detail: `Missing: ${missingList.join(', ')}.`, where });
		}
	};

	return { checkLine };
};

module.exports = rule;
