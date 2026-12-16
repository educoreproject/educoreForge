'use strict';

// The steps between the plugin's graph and the block: text nodes, order, parents and depth, vector pointers.

const crypto = require('crypto');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { addEmbedTextNodes } = require('../lib/addEmbedTextNodes');
const { numberSequences } = require('../lib/numberSequences');
const { settleParents } = require('../lib/settleParents');
const { pointToVectors } = require('../lib/pointToVectors');

const rootStableId = 's:root';
const node = (stableId, role, propertyByName) => ({ stableId, role, sourceName: 'Sample', labels: [], propertyByName });
const edge = (fromStableId, edgeType, toStableId) => ({ edgeType, fromStableId, toStableId, propertyByName: {} });

// --------------------------------------------------
// TEXT NODES

const standardFacts = {
	standardSource: 'Sample',
	stableUriPropertyName: 'sampleId',
	embedTextFacts: { embedTextLabel: 'SampleText', textPropertyListByRole: { DmeClass: ['name', 'description'] } },
};
const textSample = {
	standardFacts,
	rootStableId,
	nodeList: [
		node('s:a', 'DmeClass', { name: 'a', description: 'same' }),
		node('s:b', 'DmeClass', { name: ' same ', description: 'same' }),
		node('s:c', 'DmeProperty', { name: 'not asked for' }),
	],
	edgeList: [],
};
const withTexts = addEmbedTextNodes(textSample);
const sameHash = crypto.createHash('sha256').update('same').digest('hex');
const sameTextNode = withTexts.nodeList.find(({ propertyByName }) => propertyByName.text === 'same');

checkEqual('one node for each different text', withTexts.nodeList.length, 3 + 2);
checkEqual('its ID', sameTextNode.stableId, `s:root/embedText/${sameHash}`);
checkEqual('its path', sameTextNode.propertyByName.path, `embedText/${sameHash}`);
checkEqual(
	'an edge to each node with the text, its properties sorted',
	withTexts.edgeList
		.filter(({ fromStableId }) => fromStableId === sameTextNode.stableId)
		.map(({ toStableId, propertyByName }) => [toStableId, propertyByName.propertyNameList]),
	[
		['s:a', ['description']],
		['s:b', ['description', 'name']],
	]
);
checkEqual('a root that ends with a slash', addEmbedTextNodes({ ...textSample, rootStableId: 's:/' }).nodeList[3].stableId.slice(0, 13), 's:/embedText/');
checkIncludes(
	'a fact that nothing uses',
	addEmbedTextNodes({ ...textSample, nodeList: [node('s:a', 'DmeClass', { name: 'a' })] }).faultList.join(),
	'names description of DmeClass'
);
checkEqual('no facts, no text nodes', addEmbedTextNodes({ ...textSample, standardFacts: { embedTextFacts: null } }).nodeList.length, 3);

// --------------------------------------------------
// ORDER

const treeNodeList = [
	node(rootStableId, 'DmeStandardRoot', {}),
	node('s:a', 'DmeClass', { parentId: rootStableId }),
	node('s:p', 'DmeProperty', { parentId: 's:a' }),
	node('s:set', 'DmeOptionSet', { parentId: rootStableId }),
	node('s:v', 'DmeOptionValue', { parentId: 's:set', crossRefs: '["x"]' }),
];
const ordered = numberSequences({
	nodeList: treeNodeList,
	sequenceGroups: { first: { members: ['s:p', 's:a'], orderSemantics: 'normative' } },
});
checkEqual('its place', ordered.nodeList[1].propertyByName, {
	parentId: rootStableId,
	sequenceOrdinal: 1,
	siblingCount: 2,
	orderSemantics: 'normative',
});
checkIncludes(
	'a member that was never made',
	numberSequences({ nodeList: treeNodeList, sequenceGroups: { first: { members: ['s:z'] } } }).faultList.join(),
	'first names s:z'
);

// --------------------------------------------------
// PARENTS AND DEPTH

const settle = ({ nodeList = treeNodeList, edgeList }) => settleParents({ rootStableId, nodeList, edgeList });
const depthsOf = ({ nodeList }) => nodeList.map(({ propertyByName }) => propertyByName.depth);
const oneOwner = settle({ edgeList: [edge('s:p', 'HAS_OPTION_SET', 's:set'), edge('s:root', 'HAS_OPTION_SET', 's:set')] });

checkEqual('an option set moves to its only property', oneOwner.nodeList[3].propertyByName.parentId, 's:p');
checkEqual('depths after it moved', depthsOf(oneOwner), [0, 1, 2, 3, 4]);
checkEqual('crossRefs kept, or made', oneOwner.nodeList.slice(3).map(({ propertyByName }) => propertyByName.crossRefs), ['[]', '["x"]']);
checkEqual(
	'two owners: it stays under the root',
	depthsOf(settle({ edgeList: [edge('s:p', 'HAS_OPTION_SET', 's:set'), edge('s:q', 'HAS_OPTION_SET', 's:set')], nodeList: [...treeNodeList, node('s:q', 'DmeProperty', { parentId: 's:a' })] })),
	[0, 1, 2, 1, 2, 2]
);
const faultsWith = (...nodeList) => settle({ nodeList: [treeNodeList[0], ...nodeList], edgeList: [] }).faultList;
checkEqual(
	'a loop is refused, and what hangs on it',
	faultsWith(
		node('s:x', 'DmeClass', { parentId: 's:y' }),
		node('s:y', 'DmeClass', { parentId: 's:x' }),
		node('s:z', 'DmeClass', { parentId: 's:y' })
	).length,
	3
);
checkIncludes('a parent that is not there', faultsWith(node('s:x', 'DmeClass', { parentId: 's:gone' })).join(), 's:gone');

// --------------------------------------------------
// VECTOR POINTERS

const pointed = pointToVectors({
	nodeList: [
		node('s:a', 'DmeClass', { searchText: 'CASE 1.1 (CASE) | CASE' }),
		node('s:t', 'DmeEmbedText', { text: 'CFItem', embedSourceProperty: 'text' }),
		node('s:n', 'DmeInstance', {}),
	],
	embedder: { model: 'voyage-4-large', dimensions: 1024 },
});
checkEqual(
	'the pointers of two nodes of the gold, and none without a text',
	pointed.nodeList.map(({ embeddingRef }) => embeddingRef && embeddingRef.slice(0, 8)),
	['d885b204', '8e0b98ee', undefined]
);

finish();
