'use strict';

// Reads one standard, or one layer of it, out of a graph, in the shape nodes and edges have everywhere.
// Vectors stay behind.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { vectorIndexSlotTable } = require('../../validators/graph/graphContract.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// --------------------------------------------------
// FROM THE GRAPH'S SHAPE TO OURS

const notInPropertyByName = new Set([
	...['_id', '_source', 'stableId', 'role', 'embeddingModelVersion'],
	...Object.keys(vectorIndexSlotTable),
]);

const makeNode = ({ labels, properties }) => {
	const nameList = Object.keys(properties).filter((oneName) => !notInPropertyByName.has(oneName));
	return {
		stableId: properties.stableId,
		sourceName: properties._source,
		role: properties.role,
		labels: labels.slice().sort(),
		propertyByName: Object.fromEntries(nameList.map((oneName) => [oneName, properties[oneName]])),
	};
};

// --------------------------------------------------
// THE QUERIES

const withoutVectors = (nodeName) => {
	const nullList = Object.keys(vectorIndexSlotTable).map((oneName) => `${oneName}: null`);
	return `{labels: labels(${nodeName}), properties: ${nodeName} {.*, ${nullList.join(', ')}}}`;
};

const isBaseNode = (nodeName) => `${nodeName}._source = $sourceName AND NOT ${nodeName}:StandardLayer`;
const isLayerNode = (nodeName) =>
	`${nodeName}._source = $sourceName AND ${nodeName}:StandardLayer AND ${nodeName}.layerKey = $layerKey`;

const edgeColumns = `
	type(r) AS edgeType, properties(r) AS propertyByName,
	a.stableId AS fromStableId, a._source AS fromSourceName,
	b.stableId AS toStableId, b._source AS toSourceName`;

const makeQueries = ({ layerKey }) => {
	const isWanted = layerKey ? isLayerNode : isBaseNode;
	const joiner = layerKey ? 'OR' : 'AND';
	const edgeMatch = `
		MATCH (a:ForgedNode)-[r]->(b:ForgedNode)
		WHERE (${isWanted('a')}) ${joiner} (${isWanted('b')})`;

	return {
		nodeCypher: `
			MATCH (n:ForgedNode) WHERE ${isWanted('n')}
			RETURN ${withoutVectors('n')} AS node ORDER BY n.stableId`,
		edgeCypher: `${edgeMatch} RETURN ${edgeColumns}`,
		endpointCypher: `${edgeMatch}
			UNWIND [a, b] AS n
			WITH DISTINCT n WHERE ${isBaseNode('n')}
			RETURN ${withoutVectors('n')} AS node`,
	};
};

// --------------------------------------------------
// READ

const readStandard = ({ graphHandle, sourceName, layerKey }, callback) => {
	const { nodeCypher, edgeCypher, endpointCypher } = makeQueries({ layerKey });
	const parameters = { sourceName, layerKey: layerKey || null };
	const taskList = new taskListPlus();

	const addQuery = ({ cypher, resultName, makeResult }) => {
		taskList.push((args, next) => {
			const localCallback = (err, result) => {
				if (err) {
					next(`${moduleName}: ${err}`);
					return;
				}
				next('', { ...args, [resultName]: makeResult(result.rowList) });
			};
			graphHandle.runQuery({ cypher, parameters, readOnly: true }, localCallback);
		});
	};

	const makeNodeList = (rowList) => rowList.map((oneRow) => makeNode(oneRow.node));

	addQuery({ cypher: nodeCypher, resultName: 'nodeList', makeResult: makeNodeList });
	addQuery({ cypher: edgeCypher, resultName: 'edgeList', makeResult: (rowList) => rowList });
	if (layerKey) {
		const makeResult = (rowList) => new Map(makeNodeList(rowList).map((oneNode) => [oneNode.stableId, oneNode]));
		addQuery({ cypher: endpointCypher, resultName: 'endpointByStableId', makeResult });
	}

	pipeRunner(taskList.getList(), { endpointByStableId: new Map() }, callback);
};

module.exports = { readStandard };
