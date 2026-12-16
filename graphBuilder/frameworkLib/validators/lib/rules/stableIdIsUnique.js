'use strict';

const rule = ({ report }) => {
	const seenStableIds = new Set();

	const checkLine = ({ line, where }) => {
		if (line.kind !== 'node') {
			return;
		}
		if (line.stableId !== line.ref.id) {
			report({ detail: `ref.id is ${line.ref.id}.`, where });
		}
		if (seenStableIds.has(line.stableId)) {
			report({ detail: 'This one is here already.', where });
		}
		seenStableIds.add(line.stableId);
	};

	return { checkLine };
};

module.exports = rule;
