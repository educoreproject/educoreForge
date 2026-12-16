'use strict';

// The shared rules are tried one by one in test-baseBlock.js. Here are the rules of a relationship.

const { checkEqual, finish } = require('../../../../test/testKit');
const { checkDamages, findRuleNames, makeBlockDamager, swap } = require('../../test/damageChecks');
const { makeBaseBlock, makeRelationshipBlock, makeVectorBuffer } = require('../../test/madeUpThings');
const { validate } = require('../relationshipBlock');

// Its lines: 0 the header; 1 the copy of ant:root; 2 the copy of bee:root; 3 the edge from bee to ant.
const block = makeRelationshipBlock({
	firstBase: makeBaseBlock({ standardKey: 'ant' }),
	secondBase: makeBaseBlock({ standardKey: 'bee' }),
	decisionBlockHash: 'ab'.repeat(32),
});
const { damageLines } = makeBlockDamager({ block });

const numberTooFew = makeVectorBuffer(1).subarray(4).toString('base64');
const notFinite = makeVectorBuffer(NaN).toString('base64');
const putLaterEdgeFirst = (lines) => [...lines.slice(0, 3), { ...lines[3], type: 'EXACT_MATCH' }, lines[3]];

const damageList = [
	['nodesAreSorted', '', (lines) => swap(lines, 1, 2)],
	['edgesAreSorted', '', putLaterEdgeFirst],
	['vectorModelIsConsistent', '', (lines) => void (lines[1].embeddingModelVersion = 'model-b')],
	[
		'twoSourcesInTheBlock',
		'an edge inside one of them',
		(lines) => void (lines[3].toRef.source = 'BEE'),
	],
	['twoSourcesInTheBlock', 'a third', (lines) => void (lines[1].ref.source = 'CAT')],
	['writtenVectorHasTheRightLength', 'one too few', (lines) => void (lines[1].embedding = numberTooFew)],
	['writtenVectorHasTheRightLength', 'not a number', (lines) => void (lines[1].embedding = notFinite)],
	['producerRulesHold', 'type', (lines) => void (lines[3].type = 'REFERENCES')],
	['producerRulesHold', 'a property is missing', (lines) => void delete lines[3].properties.predicate],
	['producerRulesHold', 'a property is an empty list', (lines) => void (lines[3].properties.predicate = [])],
	['producerRulesHold', 'an unknown property', (lines) => void (lines[3].properties.zest = ['x'])],
	['producerRulesHold', 'a fixed value', (lines) => void (lines[3].properties.mappingKind = ['authored'])],
	['producerRulesHold', 'the label of the pair', (lines) => void (lines[1].labels = ['ForgedNode', 'StandardBase'])],
	['producerRulesHold', 'a copy is missing', (lines) => lines.filter((line, index) => index !== 1)],
	['producerRulesHold', 'a copy too many', (lines) => lines.slice(0, 3)],
].map(([ruleName, what, damage]) => ({ ruleName, what, request: damageLines(damage) }));

checkDamages({ validate, rightRequest: { blockBuffer: block.blockBuffer }, damageList });

// --------------------------------------------------
// A BRIDGE THAT FOUND NOTHING, AND ONE THAT COPIES NO NODES

const withoutLinks = damageLines((lines) => lines.slice(0, 1));
checkEqual('no links at all', findRuleNames({ validate, request: withoutLinks }), []);

const asStructural = (changeLines) =>
	damageLines((lines) => {
		lines[0].producer = 'structural';
		Object.assign(lines[3], {
			type: 'REFERENCES',
			properties: {
				bridgeAuthored: [true],
				crossRefLocator: ['x'],
				provenanceSource: ['y'],
				provenanceTier: ['structural'],
			},
		});
		return changeLines(lines);
	});
checkEqual('structural', findRuleNames({ validate, request: asStructural((lines) => [lines[0], lines[3]]) }), []);
checkEqual('structural with a copy', findRuleNames({ validate, request: asStructural((lines) => lines) }), ['producerRulesHold']);

finish();
