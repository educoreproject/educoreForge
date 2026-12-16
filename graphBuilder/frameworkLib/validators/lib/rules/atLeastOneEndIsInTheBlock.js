'use strict';

const rule = ({ report }) => {
	const stableIds = new Set();

	const checkLine = ({ line, where }) => {
		if (line.kind === 'node') {
			stableIds.add(line.stableId);
		}
		if (line.kind === 'edge' && !stableIds.has(line.fromRef.id) && !stableIds.has(line.toRef.id)) {
			report({ detail: `Neither ${line.fromRef.id} nor ${line.toRef.id} is here.`, where });
		}
	};

	return { checkLine };
};

module.exports = rule;
