'use strict';

const rule = ({ report }) => {
	const stableIds = new Set();

	const checkLine = ({ line, where }) => {
		if (line.kind === 'node') {
			stableIds.add(line.stableId);
		}
		if (line.kind === 'edge') {
			[line.fromRef.id, line.toRef.id]
				.filter((stableId) => !stableIds.has(stableId))
				.forEach((stableId) => report({ detail: `${stableId} is not here.`, where }));
		}
	};

	return { checkLine };
};

module.exports = rule;
