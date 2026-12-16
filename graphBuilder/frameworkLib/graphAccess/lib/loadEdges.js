'use strict';

// Puts edges in the graph. All of an edge's properties are its identity: the same edge twice is one, and
// two that differ in one property are two. An edge with a missing end is left out and given back.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { toGraphValues } = require('./toGraphValues');
const { writeInBatches, groupBy } = require('./writeInBatches');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const makeEdgeRow = (edge) => {
	const { fromStableId, toStableId, edgeType } = edge;
	const { problem, graphValueByName } = toGraphValues(edge.propertyByName);
	if (problem) {
		return { problem: `${moduleName}: edge ${fromStableId} ${edgeType} ${toStableId}: ${problem}` };
	}
	return { row: { fromStableId, toStableId, properties: graphValueByName } };
};

// The inner query ends in a count, so it gives one row even when an end is missing and nothing is merged.
// The outer one then returns only those.
const cypher = `
	UNWIND $batch AS row
	OPTIONAL MATCH (from:ForgedNode {stableId: row.fromStableId})
	OPTIONAL MATCH (to:ForgedNode {stableId: row.toStableId})
	CALL {
		WITH row, from, to
		WITH row, from, to WHERE from IS NOT NULL AND to IS NOT NULL
		CALL apoc.merge.relationship(from, $edgeType, row.properties, {}, to) YIELD rel
		RETURN count(rel) AS mergedCount
	}
	WITH row, mergedCount WHERE mergedCount = 0
	RETURN $edgeType AS edgeType, row.fromStableId AS fromStableId, row.toStableId AS toStableId`;

const loadEdges = ({ graphHandle, edgeList }, callback) => {
	const taskList = new taskListPlus();

	groupBy({ itemList: edgeList, nameOf: (oneEdge) => oneEdge.edgeType }).forEach((sameTypeList, edgeType) => {
		taskList.push((args, next) => {
			const localCallback = (err, result) => {
				if (err) {
					next(err);
					return;
				}
				next('', { leftOutList: args.leftOutList.concat(result.returnedRowList) });
			};
			const request = { graphHandle, cypher, parameters: { edgeType }, itemList: sameTypeList, makeRow: makeEdgeRow };
			writeInBatches(request, localCallback);
		});
	});

	pipeRunner(taskList.getList(), { leftOutList: [] }, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', { writtenCount: edgeList.length - args.leftOutList.length, leftOutList: args.leftOutList });
	});
};

module.exports = { loadEdges };
