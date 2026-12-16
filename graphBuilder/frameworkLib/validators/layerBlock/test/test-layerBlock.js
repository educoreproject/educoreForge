'use strict';

// The shared rules are tried one by one in test-baseBlock.js. Here are those that work differently
// for a layer, and one that shows the shared ones are running.

const { checkEqual, finish } = require('../../../../test/testKit');
const { checkDamages, findRuleNames, makeBlockDamager } = require('../../test/damageChecks');
const { makeBaseBlock, makeLayerBlock } = require('../../test/madeUpThings');
const { validate } = require('../layerBlock');

// Its lines: the header, one node, and an edge to it from a node of the base.
const block = makeLayerBlock({ base: makeBaseBlock({ standardKey: 'ant' }) });
const { damageLines } = makeBlockDamager({ block });

const damageList = [
	['stableIdIsUnique', (lines) => void (lines[1].ref.id = 'ant:other')],
	['requiredLabelsArePresent', (lines) => void (lines[1].labels = ['ForgedNode'])],
	['edgeProvenanceIsRight', (lines) => void (lines[2].properties.provenanceTier = ['inferred'])],
	['oneSourceInTheBlock', (lines) => void (lines[2].fromRef.source = 'BEE')],
	['atLeastOneEndIsInTheBlock', (lines) => void (lines[2].toRef.id = 'ant:property')],
].map(([ruleName, damage]) => ({ ruleName, request: damageLines(damage) }));

checkDamages({ validate, rightRequest: { blockBuffer: block.blockBuffer }, damageList });

const otherTier = damageLines((lines) => void (lines[2].properties.provenanceTier = ['spec-authoritative']));
checkEqual('the other tier a layer may have', findRuleNames({ validate, request: otherTier }), []);

finish();
