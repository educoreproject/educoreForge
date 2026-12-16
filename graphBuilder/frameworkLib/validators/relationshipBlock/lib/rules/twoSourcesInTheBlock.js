'use strict';

// A bridge that found nothing is a block without edges, and that has no source at all.

const rule = ({ report }) => {
	const sources = new Set();
	let edgeCount = 0;

	const checkLine = ({ line, where }) => {
		[line.ref, line.fromRef, line.toRef].filter(Boolean).forEach(({ source }) => sources.add(source));
		if (line.kind === 'edge') {
			edgeCount += 1;
			if (line.fromRef.source === line.toRef.source) {
				report({ detail: `This edge stays inside ${line.fromRef.source}.`, where });
			}
		}
	};

	const finishBlock = () => {
		if (sources.size > 2 || (sources.size < 2 && edgeCount > 0)) {
			report({ detail: `The sources are ${[...sources].join(', ')}.` });
		}
	};

	return { checkLine, finishBlock };
};

module.exports = rule;
