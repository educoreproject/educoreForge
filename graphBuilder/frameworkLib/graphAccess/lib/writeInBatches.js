'use strict';

// Writes a long list with one query, some rows at a time. Nodes and edges are both loaded this way.

const { runAtMost } = require('../../runAtMost');

const rowsPerBatch = 500;

// groupBy: itemList into a Map of lists, by what nameOf says
const groupBy = ({ itemList, nameOf }) => {
	const groupByName = new Map();
	itemList.forEach((oneItem) => {
		const groupName = nameOf(oneItem);
		if (!groupByName.has(groupName)) {
			groupByName.set(groupName, []);
		}
		groupByName.get(groupName).push(oneItem);
	});
	return groupByName;
};

// `makeRow(item)` gives { problem } or { row }. A batch's rows are made just before it is written, because
// with their vectors they are big. Gives the rows that all the queries returned. `batchesAtOnce` may be more
// than 1 only when no two batches touch the same node: otherwise they can lock each other out.
const writeInBatches = ({ graphHandle, cypher, parameters, itemList, makeRow, batchesAtOnce = 1 }, callback) => {
	const startList = [];
	for (let start = 0; start < itemList.length; start += rowsPerBatch) {
		startList.push(start);
	}

	const writeOne = (start, done) => {
		const madeList = itemList.slice(start, start + rowsPerBatch).map(makeRow);
		const badOne = madeList.find((oneMade) => oneMade.problem);
		if (badOne) {
			done(badOne.problem);
			return;
		}
		const batch = madeList.map((oneMade) => oneMade.row);
		graphHandle.runQuery({ cypher, parameters: { ...parameters, batch } }, (err, result) => {
			done(err, err ? undefined : result.rowList);
		});
	};

	runAtMost({ limit: batchesAtOnce, itemList: startList, worker: writeOne }, (err, rowLists) => {
		callback(err, err ? undefined : { returnedRowList: rowLists.flat() });
	});
};

module.exports = { writeInBatches, groupBy };
