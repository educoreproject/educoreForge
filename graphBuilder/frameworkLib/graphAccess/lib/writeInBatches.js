'use strict';

// Writes a long list with one query, some rows at a time. Nodes and edges are both loaded this way.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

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
// with their vectors they are big. Gives the rows that all the queries returned.
const writeInBatches = ({ graphHandle, cypher, parameters, itemList, makeRow }, callback) => {
	const taskList = new taskListPlus();

	for (let start = 0; start < itemList.length; start += rowsPerBatch) {
		taskList.push((args, next) => {
			const madeList = itemList.slice(start, start + rowsPerBatch).map(makeRow);
			const badOne = madeList.find((oneMade) => oneMade.problem);
			if (badOne) {
				next(badOne.problem);
				return;
			}

			const localCallback = (err, result) => {
				if (err) {
					next(err);
					return;
				}
				next('', { returnedRowList: args.returnedRowList.concat(result.rowList) });
			};
			const batch = madeList.map((oneMade) => oneMade.row);
			graphHandle.runQuery({ cypher, parameters: { ...parameters, batch } }, localCallback);
		});
	}

	pipeRunner(taskList.getList(), { returnedRowList: [] }, callback);
};

module.exports = { writeInBatches, groupBy };
