'use strict';

// Puts nodes in the graph. One that is there already gets these labels and values as well.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { toGraphValues } = require('./toGraphValues');
const { writeInBatches, groupBy } = require('./writeInBatches');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// A block has each node once, so its batches never touch the same one.
// Two at once took about two thirds of the time of one; four and eight were no faster.
const batchesAtOnce = 2;

const usualVectorPropertyName = 'embedding';

// --------------------------------------------------
// ONE NODE

const toNumberList = (vectorBuffer) => {
	const numberList = new Array(vectorBuffer.length / 4);
	for (let index = 0; index < numberList.length; index++) {
		numberList[index] = vectorBuffer.readFloatLE(index * 4);
	}
	return numberList;
};

const makeNodeRow = ({ vectorByEmbeddingRef, embeddingModelVersion }) => (node) => {
	const { problem, graphValueByName } = toGraphValues(node.propertyByName);
	if (problem) {
		return { problem: `${moduleName}: node ${node.stableId}: ${problem}` };
	}

	const properties = { ...graphValueByName, _id: node.stableId, _source: node.sourceName, role: node.role };
	if (node.embeddingRef) {
		const vectorBuffer = vectorByEmbeddingRef.get(node.embeddingRef);
		if (!vectorBuffer) {
			return { problem: `${moduleName}: node ${node.stableId}: its vector ${node.embeddingRef} is missing` };
		}
		properties[node.propertyByName.vectorPropertyName || usualVectorPropertyName] = toNumberList(vectorBuffer);
		properties.embeddingModelVersion = embeddingModelVersion;
	}
	return { row: { stableId: node.stableId, properties } };
};

// --------------------------------------------------
// ALL OF THEM, THOSE WITH THE SAME LABELS TOGETHER

const makeCypher = (labelText) => `
	UNWIND $batch AS row
	MERGE (n:ForgedNode {stableId: row.stableId})
	SET n += row.properties, n:${labelText}`;

const labelTextOf = (node) => node.labels.map((oneLabel) => `\`${oneLabel}\``).join(':');

// vectorByEmbeddingRef (a Map of buffers) and embeddingModelVersion are for nodes with an embeddingRef
const loadNodes = ({ graphHandle, nodeList, vectorByEmbeddingRef, embeddingModelVersion }, callback) => {
	const makeRow = makeNodeRow({ vectorByEmbeddingRef, embeddingModelVersion });
	const taskList = new taskListPlus();

	groupBy({ itemList: nodeList, nameOf: labelTextOf }).forEach((sameLabelList, labelText) => {
		taskList.push((args, next) => {
			const request = { graphHandle, cypher: makeCypher(labelText), itemList: sameLabelList, makeRow, batchesAtOnce };
			writeInBatches(request, (err) => next(err, args));
		});
	});

	pipeRunner(taskList.getList(), {}, (err) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', { writtenCount: nodeList.length });
	});
};

module.exports = { loadNodes, toNumberList };
