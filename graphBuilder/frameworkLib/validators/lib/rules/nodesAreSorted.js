'use strict';

const { makeLineComparer } = require('./lib/compareLines');

const rule = ({ settings: { sortKeyList }, report }) => {
	const compareLines = makeLineComparer({ sortKeyList });
	let previousLine;

	const checkLine = ({ line, where }) => {
		if (line.kind !== 'node') {
			return;
		}
		if (previousLine && compareLines(previousLine, line) > 0) {
			report({ detail: `It comes after ${previousLine.stableId}.`, where });
		}
		previousLine = line;
	};

	return { checkLine };
};

module.exports = rule;
