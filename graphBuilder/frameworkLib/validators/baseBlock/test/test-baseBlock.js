'use strict';

const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');
const { checkDamages, checkEveryRuleIsTried, makeBlockDamager, swap } = require('../../test/damageChecks');
const { makeBaseBlock } = require('../../test/madeUpThings');
const { validate } = require('../baseBlock');
const { ruleList } = require('../baseBlock.specification.json');
const { dmeTextFieldRule } = require('../../graph/graphContract.json');

// Its lines: 0 the header; 1 ant:class; 2 ant:property; 3 ant:root, with a vector;
// 4 the edge from class to property; 5 the one from root to class.
const block = makeBaseBlock({ standardKey: 'ant', searchText: 'a text' });
const { damageLines, damageText } = makeBlockDamager({ block });

// An edge that owns nothing, where the order wants it: after line 4.
const makeEdge = ({ type = 'REFERENCES', from = 'property', to = 'class', properties = {} }) => ({
	kind: 'edge',
	type,
	fromRef: { source: 'ANT', id: `ant:${from}` },
	toRef: { source: 'ANT', id: `ant:${to}` },
	properties: { ...properties, provenanceTier: ['structural'] },
});
const insertEdges = (lines, ...edgeList) => [...lines.slice(0, 5), ...edgeList.map(makeEdge), lines[5]];

// The class's description as a search text: its node goes after line 3, and its edge to the end.
const addSearchText = (lines, { text = 'the class', isOnlyNode = false, ...edgeChanges } = {}) => {
	const searchTextNode = {
		kind: 'node',
		ref: { source: 'ANT', id: 'ant:text' },
		labels: ['DmeEmbedText', 'ForgedNode', 'StandardBase'],
		stableId: 'ant:text',
		properties: { text: [text] },
	};
	const edge = makeEdge({ type: 'EMBEDS_TEXT_OF', from: 'text', properties: { propertyNameList: ['description'] }, ...edgeChanges });
	return [...lines.slice(0, 4), searchTextNode, ...lines.slice(4), ...(isOnlyNode ? [] : [edge])];
};

const textDamageList = [
	['no last line feed', (text) => text.slice(0, -1)],
	['a blank line at the end', (text) => `${text}\n`],
	['a blank line inside', (text) => text.replace('\n', '\n\n')],
	['carriage returns', (text) => text.replaceAll('\n', '\r\n')],
	['a byte-order mark', (text) => `﻿${text}`],
	['nothing at all', () => ''],
].map(([what, damage]) => ({ ruleName: 'textIsWellFormed', what, request: damageText(damage) }));

const orderDamageList = [
	['no header', (lines) => lines.slice(1)],
	['two headers', (lines) => [lines[0], ...lines]],
	['an edge before the nodes', (lines) => [lines[0], lines[4], ...lines.slice(1, 4), lines[5]]],
	['a header at the end', (lines) => [...lines, lines[0]]],
	['an unknown kind', (lines) => [...lines, { kind: 'note' }]],
	['a line without a kind', (lines) => [...lines, null]],
].map(([what, damage]) => ({ ruleName: 'linesAreInOrder', what, request: damageLines(damage) }));

const lineDamageList = [
	['stableIdIsUnique', 'twice', (lines) => [...lines.slice(0, 2), lines[1], ...lines.slice(2)]],
	['stableIdIsUnique', 'another ref.id', (lines) => void (lines[1].ref.id = 'ant:other')],
	['requiredLabelsArePresent', '', (lines) => void (lines[1].labels = ['ForgedNode'])],
	['propertyValuesAreLists', 'two types', (lines) => void (lines[1].properties.name = ['a', 1])],
	['forbiddenPropertyNames', 'a listed one', (lines) => void (lines[1].properties = { _id: ['x'], ...lines[1].properties })],
	[
		'forbiddenPropertyNames',
		'one that the node names',
		(lines) => void (lines[1].properties = { ...lines[1].properties, vector: ['x'], vectorPropertyName: ['vector'] }),
	],
	['nodesAreSorted', '', (lines) => swap(lines, 1, 2)],
	['edgesAreSorted', '', (lines) => swap(lines, 4, 5)],
	['noEdgeIsRepeated', '', (lines) => insertEdges(lines, {}, {})],
	['edgeProvenanceIsRight', 'another tier', (lines) => void (lines[4].properties.provenanceTier = ['spec-authoritative'])],
	['edgeProvenanceIsRight', 'none', (lines) => void (lines[4].properties = {})],
	['vectorModelIsConsistent', 'on the line', (lines) => void (lines[3].embeddingModelVersion = 'model-b')],
	['vectorModelIsConsistent', 'in the properties', (lines) => void (lines[3].properties.embeddingModelVersion = ['model-b'])],
	['vectorModelIsConsistent', 'without a vector', (lines) => void (lines[1].embeddingModelVersion = 'model-a')],
	['oneSourceInTheBlock', '', (lines) => void (lines[2].ref.source = 'BEE')],
	['bothEndsAreInTheBlock', '', (lines) => insertEdges(lines, { to: 'zebra' })],
	['parentHasTheEdge', 'no parentId', (lines) => void delete lines[1].properties.parentId],
	['parentHasTheEdge', 'a parent that is not here', (lines) => void (lines[2].properties.parentId = ['ant:zebra'])],
	['parentHasTheEdge', 'the edge comes from another', (lines) => void (lines[2].properties.parentId = ['ant:property'])],
	['parentHasTheEdge', 'two edges', (lines) => [...lines, makeEdge({ type: 'HAS_THING', from: 'root', to: 'class' })]],
	[
		'ownerIsTheOnlyOne',
		'',
		(lines) => insertEdges(lines, { type: 'HAS_VALUE', to: 'root' }, { type: 'HAS_VALUE', to: 'root', properties: { aa: ['x'] } }),
	],
	['rootReachesEveryNode', 'a loose child of the root', (lines) => lines.slice(0, 5)],
	['rootReachesEveryNode', 'two roots', (lines) => void (lines[1].labels = ['DmeStandardRoot', 'ForgedNode', 'StandardBase'])],
	[
		'textIsInDescription',
		'none at all',
		(lines) => lines.slice(1, 3).forEach(({ properties }) => delete properties.description),
	],
	[
		'textIsInDescription',
		'documentation alone',
		(lines) => void (lines[1].properties = { documentation: ['a text'], name: ['class'], parentId: ['ant:root'] }),
	],
	[
		'textIsInDescription',
		'an empty one',
		(lines) => lines.slice(1, 3).forEach(({ properties }) => void (properties.description = [''])),
	],
	['searchTextIsItsNodesText', 'another text', (lines) => addSearchText(lines, { text: 'the clasS' })],
	['searchTextIsItsNodesText', 'another node', (lines) => addSearchText(lines, { to: 'property' })],
	['searchTextIsItsNodesText', 'another property', (lines) => addSearchText(lines, { properties: { propertyNameList: ['name'] } })],
	[
		'searchTextIsItsNodesText',
		'one property of two',
		(lines) => addSearchText(lines, { properties: { propertyNameList: ['description', 'name'] } }),
	],
	['searchTextIsItsNodesText', 'no property named', (lines) => addSearchText(lines, { properties: {} })],
	['searchTextIsItsNodesText', 'no edge', (lines) => addSearchText(lines, { isOnlyNode: true })],
	['searchTextIsItsNodesText', 'from another node', (lines) => insertEdges(lines, { type: 'EMBEDS_TEXT_OF' })],
	['vectorPointerMatchesItsText', 'another text', (lines) => void (lines[3].properties.searchText = ['a texT'])],
	['vectorPointerMatchesItsText', 'no text', (lines) => void delete lines[3].properties.searchText],
	['everyLineRewritesToItself', 'labels', (lines) => void lines[1].labels.reverse()],
	['everyLineRewritesToItself', 'a label twice', (lines) => void lines[1].labels.push('StandardBase')],
	[
		'everyLineRewritesToItself',
		'property names',
		(lines) => void (lines[1].properties = Object.fromEntries(Object.entries(lines[1].properties).reverse())),
	],
	[
		'everyLineRewritesToItself',
		'fields',
		(lines) => {
			const { properties, ...rest } = lines[1];
			lines[1] = { properties, ...rest };
		},
	],
	['everyLineRewritesToItself', 'inner fields', (lines) => void (lines[1].ref = { id: 'ant:class', source: 'ANT' })],
].map(([ruleName, what, damage]) => ({ ruleName, what, request: damageLines(damage) }));

const damageList = [
	...textDamageList,
	{
		ruleName: 'textIsWellFormed',
		what: 'not UTF-8',
		request: { blockBuffer: Buffer.concat([block.blockBuffer.subarray(0, -1), Buffer.from([0xff, 0x0a])]) },
	},
	...orderDamageList,
	...lineDamageList,
	{ ruleName: 'everyLineRewritesToItself', what: 'a space', request: damageText((text) => text.replace('"labels":[', '"labels": [')) },
	{ ruleName: 'everyLineRewritesToItself', what: 'a cut line', request: damageText((text) => text.slice(0, -5).concat('\n')) },
];

checkDamages({ validate, rightRequest: { blockBuffer: block.blockBuffer }, damageList });
checkEveryRuleIsTried({ ruleList, damageList });

// --------------------------------------------------
// FIELDS, PLACES AND COUNTS

const getProblems = (request) => {
	let foundList;
	validate(request, (err, { problemList }) => {
		foundList = problemList;
	});
	return foundList;
};

const [fieldProblem] = getProblems(damageLines((lines) => void (lines[4].fromRef.id = 7)));
checkEqual('a wrong field', [fieldProblem.ruleName, fieldProblem.where], ['valueType', 'line 5, fromRef.id']);

const [missingField] = getProblems(damageLines((lines) => void delete lines[0].embeddingRefGrammar));
checkIncludes('a header of an older format', missingField.message, 'embeddingRefGrammar is missing');

const extraNodeList = Array.from({ length: 12 }, (unused, index) => ({ localName: `z${index}`, role: 'DmeClass' }));
const largeBlock = makeBaseBlock({ standardKey: 'ant', extraNodeList });
const manyList = getProblems(
	makeBlockDamager({ block: largeBlock }).damageLines((lines) =>
		lines.filter(({ kind }) => kind === 'node').forEach((line) => {
			line.labels = line.labels.filter((label) => label !== 'ForgedNode');
		}),
	),
);
checkEqual('ten are shown, and all are counted', [manyList.length, manyList[0].count, manyList[0].where], [10, 15, 'line 2 (ant:class)']);

// Two edges that differ only in their properties may stand either way.
const tiedRequest = damageLines((lines) => insertEdges(lines, {}, { properties: { aa: ['x'] } }));
checkEqual('tied edges', getProblems(tiedRequest), []);

// --------------------------------------------------
// NODES THAT NO PARENT OWNS

// A child of the root needs no edge from it, if something else leads there.
const otherWayRequest = damageLines((lines) => [
	...lines.slice(0, 5),
	makeEdge({ type: 'HAS_DEFINITION', from: 'root', to: 'property' }),
]);
const [looseProblem] = getProblems(otherWayRequest);
checkEqual('the class is loose', looseProblem.where, 'line 2 (ant:class)');
checkEqual(
	'now the property leads to it',
	getProblems(
		damageLines((lines) => [
			...lines.slice(0, 5),
			makeEdge({}),
			makeEdge({ type: 'HAS_DEFINITION', from: 'root', to: 'property' }),
		]),
	),
	[],
);

const addCard = (lines) => [
	...lines.slice(0, 4),
	{ ...lines[1], ref: { source: 'ANT', id: 'ant:x' }, stableId: 'ant:x', labels: ['ForgedNode', 'HubReference', 'StandardBase'], properties: { name: ['x'] } },
	...lines.slice(4),
];
checkEqual('a hub card has no parent', getProblems(damageLines(addCard)), []);

const [noParentProblem] = getProblems(damageLines((lines) => void delete lines[1].properties.parentId));
checkIncludes('no parentId: said so', noParentProblem.message, 'It has no parentId.');
const [lostParentProblem] = getProblems(damageLines((lines) => void (lines[2].properties.parentId = ['ant:zebra'])));
checkIncludes('a lost parent: said so', lostParentProblem.message, 'Its parent ant:zebra is not here.');

// --------------------------------------------------
// TEXTS

const removeDeclarations = (lines) =>
	lines.slice(1, 3).forEach((line) => {
		line.labels = ['ForgedNode', 'StandardBase'];
		delete line.properties.description;
	});
checkEqual('no class and no property needs no description', getProblems(damageLines(removeDeclarations)), []);

checkEqual('a search text', getProblems(damageLines((lines) => addSearchText(lines))), []);
const addSpacedText = (lines) => {
	lines[1].properties.description = ['another', ' the class\n'];
	return addSearchText(lines);
};
checkEqual('one of two texts, with space around it', getProblems(damageLines(addSpacedText)), []);

const { settings: textSettings } = ruleList.find(({ ruleName }) => ruleName === 'textIsInDescription');
checkEqual('the graph contract says the same', textSettings, dmeTextFieldRule);

finish();
