'use strict';

const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');
const { checkDamages, checkEveryRuleIsTried, makeBlockDamager, swap } = require('../../test/damageChecks');
const { makeBaseBlock } = require('../../test/madeUpThings');
const { validate } = require('../baseBlock');
const { ruleList } = require('../baseBlock.specification.json');

// Its lines: 0 the header; 1 ant:class; 2 ant:property; 3 ant:root, with a vector;
// 4 the edge from class to property; 5 the one from root to class.
const block = makeBaseBlock({ standardKey: 'ant', searchText: 'a text' });
const { damageLines, damageText } = makeBlockDamager({ block });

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
	['noEdgeIsRepeated', '', (lines) => [...lines, lines[5]]],
	['edgeProvenanceIsRight', 'another tier', (lines) => void (lines[4].properties.provenanceTier = ['spec-authoritative'])],
	['edgeProvenanceIsRight', 'none', (lines) => void (lines[4].properties = {})],
	['vectorModelIsConsistent', 'on the line', (lines) => void (lines[3].embeddingModelVersion = 'model-b')],
	['vectorModelIsConsistent', 'in the properties', (lines) => void (lines[3].properties.embeddingModelVersion = ['model-b'])],
	['vectorModelIsConsistent', 'without a vector', (lines) => void (lines[1].embeddingModelVersion = 'model-a')],
	['oneSourceInTheBlock', '', (lines) => void (lines[2].ref.source = 'BEE')],
	['bothEndsAreInTheBlock', '', (lines) => void (lines[5].toRef.id = 'ant:zebra')],
	['vectorPointerMatchesItsText', 'another text', (lines) => void (lines[3].properties.searchText = ['a texT'])],
	['vectorPointerMatchesItsText', 'no text', (lines) => void delete lines[3].properties.searchText],
	['everyLineRewritesToItself', 'labels', (lines) => void lines[1].labels.reverse()],
	['everyLineRewritesToItself', 'a label twice', (lines) => void lines[1].labels.push('StandardBase')],
	['everyLineRewritesToItself', 'property names', (lines) => void (lines[1].properties = { role: ['DmeClass'], name: ['class'] })],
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
			line.labels = ['StandardBase'];
		}),
	),
);
checkEqual('ten are shown, and all are counted', [manyList.length, manyList[0].count, manyList[0].where], [10, 15, 'line 2 (ant:class)']);

// Two edges that differ only in their properties may stand either way.
const tiedRequest = damageLines((lines) => [...lines, { ...lines[5], properties: { aa: ['x'], provenanceTier: ['structural'] } }]);
checkEqual('tied edges', getProblems(tiedRequest), []);

finish();
