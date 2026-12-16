'use strict';

const sortLayer = require('../sortLayer');
const collectStatements = require('../../../../../pluginLib/promotion/collectStatements');
const { makeNode, makeEdge } = require('../../../../../pluginLib/promotion/test/compareSides');
const { checkEqual, finish } = require('../../../../../test/testKit');

const graph = {
	nodeList: [makeNode({ stableId: 'layer', role: 'DmeLayerRoot' }), makeNode({ stableId: 'item', role: 'DmeItem' })],
	edgeList: [makeEdge('base HAS_LAYER layer'), makeEdge('layer DECLARES item'), makeEdge('class HAS item')],
	endpointByStableId: new Map([
		['base', makeNode({ stableId: 'base' })],
		['class', makeNode({ stableId: 'class' })],
	]),
};
const sort = (changed) => {
	const statements = collectStatements();
	const { itemNodeList, linkEdgeList } = sortLayer({ graph: { ...graph, ...changed }, itemRole: 'DmeItem', declaringEdgeType: 'DECLARES', statements });
	return [statements.faultList, [...statements.statementByKey.keys()], itemNodeList.length, linkEdgeList.map(({ edgeType }) => edgeType)];
};

checkEqual('a layer', sort(), [[], [], 1, ['HAS']]);
checkEqual('an item that the root does not declare', sort({ edgeList: [graph.edgeList[0], graph.edgeList[2]] })[1], ['unread|item|DmeItem|of another role, or not declared once']);
checkEqual('a layer that the standard does not hold', sort({ edgeList: graph.edgeList.slice(1) })[1], [
	'unread|layer|HAS_LAYER|not held by the standard once',
]);
checkEqual('no root', sort({ nodeList: graph.nodeList.slice(1), edgeList: [] }), [['the layer has no root'], [], 0, []]);
checkEqual('two roots', sort({ nodeList: [...graph.nodeList, graph.nodeList[0]] })[0], ['the layer has several roots']);
checkEqual('an edge to nothing', sort({ edgeList: [makeEdge('item HAS gone')] })[0], ['the edge HAS item gone leads nowhere']);

finish();
