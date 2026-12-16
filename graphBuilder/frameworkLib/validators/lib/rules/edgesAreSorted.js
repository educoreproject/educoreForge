'use strict';

// Two edges that differ only in their properties may stand in either order: one stored block has
// such a pair the other way round from the way the writer puts it.

const { edgeSortNameList } = require('../blockText/lib/lineOrder');
const { makeLineComparer } = require('./lib/compareLines');

const rule = ({ header, specification, report }) => {
	const compareLines = makeLineComparer({ sortKeyList: edgeSortNameList({ header, specification }) });
	let previousLine;

	const checkLine = ({ line, where }) => {
		if (line.kind !== 'edge') {
			return;
		}
		if (previousLine && compareLines(previousLine, line) > 0) {
			report({ detail: `${line.fromRef.id} ${line.type} ${line.toRef.id} comes too late.`, where });
		}
		previousLine = line;
	};

	return { checkLine };
};

module.exports = rule;
