'use strict';

// Ten nodes and some edges, typed by hand: one made-up standard, with a vector of each kind, and one layer.

const makeNode = ({ name, role, labels, propertyByName, embeddingRef }) => ({
	stableId: `tiny:${name}`,
	sourceName: 'Tiny',
	role,
	labels: ['ForgedNode', ...labels].sort(),
	propertyByName,
	...(embeddingRef ? { embeddingRef } : {}),
});

const makeEdge = (fromName, edgeType, toName, propertyByName) => ({
	edgeType,
	fromStableId: `tiny:${fromName}`,
	toStableId: `tiny:${toName}`,
	fromSourceName: 'Tiny',
	toSourceName: 'Tiny',
	propertyByName: { provenanceTier: 'structural', ...propertyByName },
});

const baseNodeList = [
	{ name: 'root', role: 'DmeStandardRoot', labels: ['DmeStandardRoot', 'StandardBase'], propertyByName: { name: 'Tiny', version: '1' } },
	{ name: 'Person', role: 'DmeClass', labels: ['DmeClass', 'StandardBase'], propertyByName: { name: 'Person', depth: 1, searchText: 'Person', weight: 2 }, embeddingRef: 'vectorOne' },
	{ name: 'Person.first', role: 'DmeProperty', labels: ['DmeProperty', 'StandardBase'], propertyByName: { name: 'first', depth: 2, sequence: 1, sourceFiles: ['a.yaml'], isRequired: true } },
	{ name: 'Person.last', role: 'DmeProperty', labels: ['DmeProperty', 'StandardBase'], propertyByName: { name: 'last', depth: 2, sequence: 2, sourceFiles: ['a.yaml', 'b.yaml'], isRequired: false } },
	{ name: 'School', role: 'DmeClass', labels: ['DmeClass', 'StandardBase'], propertyByName: { name: 'École', depth: 1, aliases: [] } },
	{ name: 'School.kind', role: 'DmeProperty', labels: ['DmeProperty', 'StandardBase'], propertyByName: { name: 'kind', depth: 2, maxLength: '20', ratio: 0.5 } },
	{ name: 'Kinds', role: 'DmeOptionSet', labels: ['DmeOptionSet', 'StandardBase'], propertyByName: { name: 'Kinds' } },
	{ name: 'text', role: 'DmeEmbedText', labels: ['DmeEmbedText', 'StandardBase'], propertyByName: { text: 'a person', vectorPropertyName: 'textEmbedding', embedSourceProperty: 'text' }, embeddingRef: 'vectorTwo' },
].map(makeNode);

const layerNodeList = [
	{ name: 'note', role: 'Note', labels: ['StandardLayer'], propertyByName: { name: 'note', layerKey: 'notes' } },
	{ name: 'otherNote', role: 'Note', labels: ['StandardLayer'], propertyByName: { name: 'other', layerKey: 'others' } },
].map(makeNode);

const baseEdgeList = [
	makeEdge('root', 'HAS_CLASS', 'Person', {}),
	makeEdge('root', 'HAS_CLASS', 'School', {}),
	makeEdge('Person', 'HAS_PROPERTY', 'Person.first', { sequence: 1 }),
	makeEdge('Person', 'HAS_PROPERTY', 'Person.last', { sequence: 2 }),
	makeEdge('Person.first', 'REFERENCES', 'School', { via: 'one' }),
	makeEdge('Person.first', 'REFERENCES', 'School', { via: 'two' }),
];
const layerEdgeList = [makeEdge('note', 'ABOUT', 'Person', {})];

const sameEdgeAgain = makeEdge('root', 'HAS_CLASS', 'Person', {});
const edgeWithMissingEnd = makeEdge('Person', 'HAS_PROPERTY', 'Person.nowhere', {});

const embeddingDims = 4;
const vectorByName = { vectorOne: [1, 0.5, -2.5, 0], vectorTwo: [0, 1, 0, 0.25] };
const vectorByEmbeddingRef = new Map(
	Object.keys(vectorByName).map((oneName) => [oneName, Buffer.from(new Float32Array(vectorByName[oneName]).buffer)]),
);

module.exports = {
	baseNodeList, layerNodeList, baseEdgeList, layerEdgeList, sameEdgeAgain, edgeWithMissingEnd,
	embeddingDims, vectorByName, vectorByEmbeddingRef,
};
