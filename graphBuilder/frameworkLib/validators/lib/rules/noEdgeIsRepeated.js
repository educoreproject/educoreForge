'use strict';

// In a sorted block the same two edges are neighbours, with nothing between them but others that
// have the same type and ends. So only those are remembered.

const { edgeSortNameList } = require('../blockText/lib/lineOrder');
const { makeLineComparer } = require('./lib/compareLines');

const rule = ({ header, specification, report }) => {
	const compareLines = makeLineComparer({ sortKeyList: edgeSortNameList({ header, specification }) });
	let previousLine;
	let tiedLineTexts = new Set();

	const checkLine = ({ line, lineText, where }) => {
		if (line.kind !== 'edge') {
			return;
		}
		if (!previousLine || compareLines(previousLine, line) !== 0) {
			tiedLineTexts = new Set();
		}
		if (tiedLineTexts.has(lineText)) {
			report({ detail: `${line.fromRef.id} ${line.type} ${line.toRef.id}.`, where });
		}
		tiedLineTexts.add(lineText);
		previousLine = line;
	};

	return { checkLine };
};

module.exports = rule;
