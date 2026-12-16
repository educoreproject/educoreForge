'use strict';

const rule = ({ report }) => {
	let blockSource;

	const checkSource = ({ source, where }) => {
		blockSource = blockSource || source;
		if (source !== blockSource) {
			report({ detail: `${source} is here beside ${blockSource}.`, where });
		}
	};

	const checkLine = ({ line, where }) => {
		[line.ref, line.fromRef, line.toRef].filter(Boolean).forEach(({ source }) => checkSource({ source, where }));
	};

	return { checkLine };
};

module.exports = rule;
