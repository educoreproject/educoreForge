'use strict';

const sortGraph = require('../sortGraph');
const { makeNode, makeEdge } = require('./compareSides');
const { checkEqual, finish } = require('../../../test/testKit');

const nodeList = [
	makeNode({ stableId: 'root', role: 'DmeStandardRoot' }),
	makeNode({ stableId: 'Colour', role: 'DmeClass' }),
	makeNode({ stableId: 'Size', role: 'DmeClass' }),
	makeNode({ stableId: 'hue', role: 'DmeProperty' }),
	makeNode({ stableId: 'text', role: 'DmeEmbedText' }),
];
const edgeList = [
	makeEdge('root HAS_CLASS Colour'),
	makeEdge('Colour HAS_PROPERTY hue'),
	makeEdge('Size HAS_PROPERTY hue'),
	makeEdge('Size REFERENCES Colour'),
	makeEdge('Colour HAS_EMBED_TEXT text'),
];
const listEdges = (list) => list.map(({ fromStableId, edgeType, toStableId }) => `${fromStableId} ${edgeType} ${toStableId}`);

const sorted = sortGraph({ nodeList, edgeList });
checkEqual('no faults', sorted.faultList, []);
checkEqual('what stands for the source', sorted.sourceNodeList.map(({ stableId }) => stableId), ['Colour', 'Size', 'hue']);
checkEqual('what holds what', listEdges(sorted.ownerEdgeList), ['root HAS_CLASS Colour', 'Colour HAS_PROPERTY hue', 'Size HAS_PROPERTY hue']);
checkEqual('the others', listEdges(sorted.linkEdgeList), ['Size REFERENCES Colour']);
checkEqual('one owner, two and none', sorted.sourceNodeList.map(sorted.describeOwner), ['root', 'nothing', 'Colour and Size']);

checkEqual('no root', sortGraph({ nodeList: nodeList.slice(1), edgeList: [] }).faultList, ['the graph has 0 roots, not one']);
checkEqual('an edge to nothing', sortGraph({ nodeList, edgeList: [makeEdge('root HAS_CLASS Gone')] }).faultList, [
	'the edge HAS_CLASS root Gone leads nowhere',
]);

finish();
