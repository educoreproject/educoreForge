'use strict';

// Compares every content node and edge of a graph with the blocks it was made from. It asks the graph with
// its own queries, so that a mistake in graphAccess doesn't hide itself.

const crypto = require('crypto');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { getBlockKind } = require('../../../frameworkLib/validators/lib/blockKinds');
const { readBlockText } = require('../../../frameworkLib/validators/lib/blockText/blockText');
const { integerValuedPropertyNameList } = require('../../../frameworkLib/validators/graph/graphContract.json');

const nodesPerQuery = 2000;
const vectorsPerCall = 5000;
const shownCount = 5;
const ignore = () => {};

const sha256 = (...partList) => {
	const hash = crypto.createHash('sha256');
	partList.forEach((onePart) => hash.update(onePart));
	return hash.digest('base64');
};
const sortedText = (table) => JSON.stringify(Object.keys(table).sort().map((oneName) => [oneName, table[oneName]]));

// --------------------------------------------------
// WHAT THE BLOCKS SAY

const hashOfNode = ({ labels, properties, vectorHash }) => sha256(JSON.stringify([...labels].sort()), sortedText(properties), vectorHash);
const hashOfEdge = ({ edgeType, fromStableId, toStableId, properties }) =>
	sha256(JSON.stringify([edgeType, fromStableId, toStableId]), sortedText(properties));

const readVectorHashes = ({ stores, vectorIdList }, callback) => {
	const taskList = new taskListPlus();
	const vectorHashById = new Map();
	for (let start = 0; start < vectorIdList.length; start += vectorsPerCall) {
		taskList.push((args, next) => {
			stores.getVectorList({ vectorIdList: vectorIdList.slice(start, start + vectorsPerCall) }, (err, vectorList) => {
				if (!err) {
					vectorList.forEach(({ vectorId, vectorBuffer }) => vectorHashById.set(vectorId, sha256(vectorBuffer)));
				}
				next(err, args);
			});
		});
	}
	pipeRunner(taskList.getList(), {}, (err) => callback(err, vectorHashById));
};

const expectBlock = ({ stores, schemaBlockRefId, blockType, nodeHashById, edgeHashes }, callback) => {
	stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
		if (err) {
			callback(err);
			return;
		}
		const nodeList = [];
		let header;
		readBlockText({
			blockBuffer: blockRow.blockBuffer,
			onHeader: (oneHeader) => {
				header = oneHeader;
			},
			onNode: getBlockKind({ blockType }).givesNodesToGraph ? (oneNode) => nodeList.push(oneNode) : ignore,
			onEdge: ({ propertyByName, ...edge }) => edgeHashes.set(hashOfEdge({ ...edge, properties: propertyByName }), edge),
		});
		const vectorIds = new Set(nodeList.map(({ embeddingRef }) => embeddingRef).filter(Boolean));
		readVectorHashes({ stores, vectorIdList: [...vectorIds] }, (vectorErr, vectorHashById) => {
			nodeList.forEach(({ stableId, sourceName, role, labels, propertyByName, embeddingRef }) => {
				const properties = {
					...{ ...propertyByName, stableId, _id: stableId, _source: sourceName, role },
					...(embeddingRef && { embeddingModelVersion: header.embeddingModelVersion }),
				};
				const vectorHash = embeddingRef ? vectorHashById.get(embeddingRef) : '';
				nodeHashById.set(stableId, hashOfNode({ labels, properties, vectorHash }));
			});
			callback(vectorErr);
		});
	});
};

// --------------------------------------------------
// WHAT THE GRAPH SAYS

const nodeCypher = `
	MATCH (n:ForgedNode) WHERE n._source IS NOT NULL AND n.stableId > $after
	RETURN n.stableId AS stableId, labels(n) AS labels, properties(n) AS properties ORDER BY n.stableId LIMIT toInteger($limit)`;
const edgeCypher = `
	MATCH (from {_source: $sourceName})-[r]->(to) WHERE to._source IS NOT NULL
	RETURN type(r) AS edgeType, from.stableId AS fromStableId, to.stableId AS toStableId, properties(r) AS properties`;
const wrongTypeCypher = `
	UNWIND $nameList AS name
	CALL (name) {
		MATCH (n) WHERE n[name] IS NOT NULL AND valueType(n[name]) CONTAINS 'FLOAT' RETURN n.stableId AS found
		UNION ALL
		MATCH (a)-[r]->() WHERE r[name] IS NOT NULL AND valueType(r[name]) CONTAINS 'FLOAT' RETURN a.stableId AS found
	}
	RETURN name, count(found) AS count`;

const toFloatBuffer = (numberList) => Buffer.from(new Float32Array(numberList).buffer);

const readNodes = ({ graphHandle, after, onNode }, callback) => {
	graphHandle.runQuery({ cypher: nodeCypher, parameters: { after, limit: nodesPerQuery }, readOnly: true }, (err, result) => {
		if (err || result.rowList.length === 0) {
			callback(err);
			return;
		}
		result.rowList.forEach(onNode);
		readNodes({ graphHandle, after: result.rowList[result.rowList.length - 1].stableId, onNode }, callback);
	});
};

// --------------------------------------------------
// COMPARE

// gives problemList, empty when the graph and the blocks are the same
const compareGraph = ({ stores, graphHandle, memberList }, callback) => {
	const nodeHashById = new Map();
	const edgeHashes = new Map();
	const problemList = [];
	const addProblem = (message, exampleList) => {
		if (exampleList.length > 0) {
			problemList.push({ message, count: exampleList.length, exampleList: exampleList.slice(0, shownCount) });
		}
	};
	const taskList = new taskListPlus();

	memberList.forEach(({ schemaBlockRefId, blockType }) => {
		taskList.push((args, next) => expectBlock({ stores, schemaBlockRefId, blockType, nodeHashById, edgeHashes }, (err) => next(err, args)));
	});

	taskList.push((args, next) => {
		const sourceNames = new Set();
		const strangeList = [];
		const differentList = [];
		const seenIds = new Set();
		const onNode = ({ stableId, labels, properties: { embedding, textEmbedding, ...properties } }) => {
			const numberList = embedding || textEmbedding;
			const vectorHash = numberList ? sha256(toFloatBuffer(numberList)) : '';
			sourceNames.add(properties._source);
			seenIds.add(stableId);
			if (!nodeHashById.has(stableId)) {
				strangeList.push(stableId);
			} else if (nodeHashById.get(stableId) !== hashOfNode({ labels, properties, vectorHash })) {
				differentList.push(stableId);
			}
		};
		readNodes({ graphHandle, after: '', onNode }, (err) => {
			addProblem('nodes only in the graph', strangeList);
			addProblem('nodes that differ', differentList);
			addProblem('nodes only in the blocks', [...nodeHashById.keys()].filter((stableId) => !seenIds.has(stableId)));
			next(err, { sourceNameList: [...sourceNames] });
		});
	});

	taskList.push((args, next) => {
		const seenHashes = new Set();
		const strangeList = [];
		const edgeTaskList = new taskListPlus();
		args.sourceNameList.forEach((sourceName) => {
			edgeTaskList.push((ignored, edgeNext) => {
				graphHandle.runQuery({ cypher: edgeCypher, parameters: { sourceName }, readOnly: true }, (err, result) => {
					if (err) {
						edgeNext(err);
						return;
					}
					result.rowList.forEach((oneEdge) => {
						const edgeHash = hashOfEdge(oneEdge);
						if (seenHashes.has(edgeHash) || !edgeHashes.has(edgeHash)) {
							strangeList.push(oneEdge);
						}
						seenHashes.add(edgeHash);
					});
					edgeNext('', {});
				});
			});
		});
		pipeRunner(edgeTaskList.getList(), {}, (err) => {
			const hasBothEnds = ({ fromStableId, toStableId }) => nodeHashById.has(fromStableId) && nodeHashById.has(toStableId);
			const missingList = [...edgeHashes].filter(([edgeHash, edge]) => !seenHashes.has(edgeHash) && hasBothEnds(edge));
			addProblem('edges only in the graph, or there twice', strangeList);
			addProblem('edges only in the blocks', missingList.map(([, edge]) => edge));
			next(err, { ...args, comparedCount: { nodeCount: nodeHashById.size, edgeCount: seenHashes.size } });
		});
	});

	taskList.push((args, next) => {
		const request = { cypher: wrongTypeCypher, parameters: { nameList: integerValuedPropertyNameList }, readOnly: true };
		graphHandle.runQuery(request, (err, result) => {
			addProblem('integers stored as decimal numbers', err ? [] : result.rowList.filter(({ count }) => count > 0));
			next(err, args);
		});
	});

	pipeRunner(taskList.getList(), {}, (err, args) => callback(err, err ? undefined : { problemList, ...args.comparedCount }));
};

module.exports = { compareGraph };
