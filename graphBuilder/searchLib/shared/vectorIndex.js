'use strict';

// Reads the vectors of some nodes and finds the ones nearest to a given vector.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const bytesPerNumber = 4;

const measureLength = (numberList) => {
	let sum = 0;
	for (let position = 0; position < numberList.length; position++) {
		sum += numberList[position] * numberList[position];
	}
	return Math.sqrt(sum);
};

const openVector = ({ vectorBuffer }) => {
	const numberList = new Float32Array(vectorBuffer.length / bytesPerNumber);
	Buffer.from(numberList.buffer).set(vectorBuffer);
	return { numberList, length: measureLength(numberList) };
};

const cosineOf = (left, right) => {
	const leftList = left.numberList;
	const rightList = right.numberList;
	let sum = 0;
	for (let position = 0; position < leftList.length; position++) {
		sum += leftList[position] * rightList[position];
	}
	return sum / (left.length * right.length);
};

// A higher score first. Equal scores are settled by stableId, so the order is always the same.
const isBetter = (left, right) =>
	left.score > right.score || (left.score === right.score && left.stableId < right.stableId);

const putInOrder = ({ bestList, hit, limit }) => {
	const isFull = bestList.length === limit;
	if (isFull && !isBetter(hit, bestList[limit - 1])) {
		return;
	}
	if (isFull) {
		bestList.pop();
	}
	let position = bestList.length;
	while (position > 0 && isBetter(hit, bestList[position - 1])) {
		position -= 1;
	}
	bestList.splice(position, 0, hit);
};

// --------------------------------------------------
// THE VECTORS OF SOME NODES, BY STABLEID

const readVectors = ({ nodeList, getVectorList }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		const unembedded = nodeList.find(({ embeddingRef }) => !embeddingRef);
		next(unembedded ? `${moduleName}: ${unembedded.stableId} has no vector` : '', args);
	});

	taskList.push((args, next) => {
		const vectorIdList = [...new Set(nodeList.map(({ embeddingRef }) => embeddingRef))];
		getVectorList({ vectorIdList }, (err, vectorList) => next(err, { ...args, vectorList }));
	});

	taskList.push((args, next) => {
		const vectorById = new Map(
			args.vectorList.map(({ vectorId, vectorBuffer }) => [vectorId, openVector({ vectorBuffer })]),
		);
		const unusable = nodeList.find(({ embeddingRef }) => {
			const vector = vectorById.get(embeddingRef);
			return !vector || !(vector.length > 0);
		});
		if (unusable) {
			next(`${moduleName}: the vector of ${unusable.stableId} is missing or all zero`);
			return;
		}
		const vectorByStableId = new Map(
			nodeList.map(({ stableId, embeddingRef }) => [stableId, vectorById.get(embeddingRef)]),
		);
		next('', { ...args, vectorByStableId });
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		callback('', { vectorByStableId: args.vectorByStableId });
	});
};

// --------------------------------------------------
// THE NEAREST

const findNearest = ({ vector, vectorByStableId, limit, minScore }) => {
	const bestList = [];
	vectorByStableId.forEach((otherVector, stableId) => {
		const score = cosineOf(vector, otherVector);
		if (score >= minScore) {
			putInOrder({ bestList, hit: { stableId, score }, limit });
		}
	});
	return bestList;
};

// Vectors of two models can't be compared.
const findModelFault = ({ sourceBlock, targetBlock }) => {
	const sourceModel = sourceBlock.header.embeddingModelVersion;
	const targetModel = targetBlock.header.embeddingModelVersion;
	return sourceModel === targetModel
		? ''
		: `${moduleName}: ${sourceBlock.subject} has vectors of ${sourceModel} and ${targetBlock.subject} of ${targetModel}`;
};

module.exports = { readVectors, findNearest, cosineOf, findModelFault };
