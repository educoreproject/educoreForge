'use strict';

// placeBlocks, sortBlocks and findIncomplete on made-up blocks. A block's ID here is a short name.

const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { firstMemberRuleList } = require('../../../frameworkLib/validators/manifest/manifest.specification.json');
const { findPlace } = require('../lib/findPlace');
const { placeBlocks } = require('../lib/placeBlocks');
const { findSharedPlaces } = require('../lib/findSharedPlaces');
const { sortBlocks } = require('../lib/sortBlocks');
const { findIncomplete } = require('../lib/findIncomplete');

// --------------------------------------------------
// MADE-UP BLOCKS

const makeBase = (schemaBlockRefId, standardKey, version) => ({
	schemaBlockRefId,
	blockType: 'standardBase',
	subject: `${standardKey}@${version}_base`,
	requiredSchemaBlockRefIdList: [],
});
const makeLayer = (schemaBlockRefId, base, layerKey) => ({
	schemaBlockRefId,
	blockType: 'layer',
	subject: base.subject.replace('_base', `_layer_${layerKey}@1`),
	requiredSchemaBlockRefIdList: [base.schemaBlockRefId],
});
const makeRelationship = (schemaBlockRefId, baseOne, baseTwo, ending = 'close') => ({
	schemaBlockRefId,
	blockType: 'relationship',
	subject: `${baseOne.subject.replace('_base', '')}_rel_${baseTwo.subject.replace('_base', '')}_${ending}`,
	requiredSchemaBlockRefIdList: [baseOne.schemaBlockRefId, baseTwo.schemaBlockRefId],
});

const A1 = makeBase('A1', 'apple', '1_0');
const A2 = makeBase('A2', 'apple', '1_0');
const A3 = makeBase('A3', 'apple', '2_0');
const B1 = makeBase('B1', 'birch', 'unknown_02');
const O1 = makeBase('O1', firstMemberRuleList[0].standardKey, '0_4');
const LA = makeLayer('LA', A1, 'guide');
const LA2 = makeLayer('LA2', A1, 'notes');
const R1 = makeRelationship('R1', A1, B1);

const idsOf = (blockList) => blockList.map(({ schemaBlockRefId }) => schemaBlockRefId).join(' ');
const make = ({ starting = [], listed, additive = false }) => {
	const { problem, ...placed } = placeBlocks({ startingMemberList: starting, newBlockList: listed, additive });
	return problem ? { problem } : { ...placed, order: idsOf(sortBlocks(placed)) };
};

// --------------------------------------------------
// TWO BLOCKS WITH ONE PLACE

const sharedIds = (memberList) => idsOf(findSharedPlaces({ memberList }));
checkEqual('two releases of one standard', sharedIds([A1, LA, B1, A3]), 'A1 A3');
checkEqual('two bridges of one pair', sharedIds([A1, B1, R1, makeRelationship('R2', A3, B1)]), 'R1 R2');
checkEqual('each has its own place', sharedIds([A1, B1, LA, LA2, R1, makeRelationship('R3', A1, B1, 'exact')]), '');

// --------------------------------------------------
// PLACES

const placeOf = (blockType, subject) => findPlace({ blockType, subject }).place;
checkEqual('base', placeOf('standardBase', 'willow@unknown_02_base'), 'standardBase, willow');
checkEqual('layer', placeOf('layer', 'apple@14_0_0_0_layer_guide@14'), 'layer, apple, guide');
checkEqual('inferred', placeOf('relationship', 'birch@R_2_rel_cedar@1_1_close'), 'relationship, birch, cedar, inferred, ');
checkEqual('authored', placeOf('relationship', 'birch@R_2_rel_cedar@1_1_exact'), 'relationship, birch, cedar, authored, ');
checkEqual('discriminator', placeOf('relationship', 'birch@R_2_rel_cedar@1_1_close~row'), 'relationship, birch, cedar, inferred, row');
checkIncludes('not a subject', findPlace({ blockType: 'layer', subject: 'apple@14_base' }).problem, 'apple@14_base');

// --------------------------------------------------
// REPLACE OR ADD

const starting = [A1, B1, R1];
const replaced = make({ starting, listed: [A2] });
checkEqual('a new base replaces', replaced.order, 'A2 B1 R1');
checkEqual('and is named', replaced.replacedList, [{ oldSchemaBlockRefId: 'A1', newSchemaBlockRefId: 'A2' }]);
checkEqual('additive', make({ starting, listed: [A2], additive: true }).order, 'A1 B1 A2 R1');
checkEqual('a new version replaces', make({ starting, listed: [A3] }).order, 'A3 B1 R1');
checkEqual('one that is there already', make({ starting, listed: [A1] }), { memberList: starting, addedList: [], replacedList: [], order: 'A1 B1 R1' });
checkEqual('two for one place: both go in', make({ starting, listed: [A2, A3] }).order, 'A2 B1 A3 R1');
checkEqual('listed with the old one: both stay', make({ starting, listed: [A1, A3] }).order, 'A1 B1 A3 R1');
checkEqual('two in the place, one with the same subject', make({ starting: [A1, A3, B1], listed: [A2] }).order, 'A2 A3 B1');
const A4 = makeBase('A4', 'apple', '4_0');
checkIncludes('two in the place, neither with it', make({ starting: [A1, A3, B1], listed: [A4] }).problem, 'A1 (apple@1_0_base), A3 (apple@2_0_base)');

// --------------------------------------------------
// THE ORDER

checkEqual('from nothing', make({ listed: [R1, LA, B1, A1] }).order, 'B1 A1 LA R1');
checkEqual('each base with its layers', make({ listed: [A1, B1, LA, LA2, R1] }).order, 'A1 LA LA2 B1 R1');
checkEqual('the one that must be first', make({ listed: [A1, R1, B1, O1] }).order, 'O1 A1 B1 R1');
checkEqual('a layer without its base', make({ listed: [LA, LA2, B1, R1] }).order, 'B1 LA LA2 R1');
checkEqual('a layer by itself', make({ listed: [LA] }).order, 'LA');
checkEqual('a layer with the base it requires, not another of that standard', make({ listed: [A3, A1, LA] }).order, 'A3 A1 LA');
checkEqual('a carried block after what it requires', make({ starting: [LA, R1, B1], listed: [A1], additive: true }).order, 'B1 A1 LA R1');
checkEqual('positions', sortBlocks({ memberList: [A1], addedList: [B1] }).map(({ position }) => position), [0, 1]);

// --------------------------------------------------
// INCOMPLETE BLOCKS

const requiredSubjectTable = { A1, B1 };
checkEqual('a changed base', findIncomplete({ memberList: [A3, B1, R1], requiredSubjectTable }), {
	missingBaseList: [],
	changedBaseList: [{ schemaBlockRefId: 'R1', subject: R1.subject, requiredSubject: A1.subject, presentSubject: A3.subject }],
});
checkEqual(
	'a relationship by itself',
	findIncomplete({ memberList: [R1], requiredSubjectTable }).missingBaseList.map(({ requiredSubject }) => requiredSubject),
	[A1.subject, B1.subject],
);
checkEqual('no list of what is required', findIncomplete({ memberList: [{ ...R1, requiredSchemaBlockRefIdList: undefined }] }), {
	missingBaseList: [],
	changedBaseList: [],
});

finish();
