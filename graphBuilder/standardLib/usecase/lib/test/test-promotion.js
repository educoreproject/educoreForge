'use strict';

// A small graph and the document it must give back, both typed by hand.

const { listValues } = require('../promotion/listValues');
const { readGraphStatements } = require('../promotion/readGraphStatements');
const addStatement = require('../../../../pluginLib/promotion/addStatement');
const { checkEqual, finish } = require('../../../../test/testKit');

const makeNode = (stableId, role, propertyByName) => ({ stableId, role, propertyByName: { path: stableId, ...propertyByName } });
const makeEdge = (fromStableId, edgeType, toStableId, propertyByName) => ({ fromStableId, edgeType, toStableId, propertyByName });

const nodeList = [
	makeNode('root', 'DmeStandardRoot', { version: '1' }),
	makeNode('uc:send', 'DmeUseCase', { name: 'Send a parcel', shortName: 'SEND', primaryActorToken: 'Sender' }),
	makeNode('actor:sender', 'DmeActor', { name: 'Sender', actorKind: 'human' }),
	makeNode('us:pack', 'DmeUserStory', { name: 'packs', intention: 'it is ready', actorToken: 'actor:sender' }),
	makeNode('usecase:event/send/triggeredBy', 'DmeEvent', { name: 'A birthday' }),
	makeNode('subj:parcel', 'DmeSubject', {}),
	makeNode('usecase:ref/BOXES/B1', 'DmeExternalReference', {
		...{ name: 'Lid', referenceKind: 'element', citedStandard: 'BOXES', citedIdentifier: 'B1' },
		...{ citedStableId: 'https://boxes.org/B1', resolutionAnchor: 'graph', linkageStatus: 'linked' },
	}),
	makeNode('uc:wrap', 'DmeUseCase', { name: 'Wrap it', shortName: 'WRAP', primaryActorIsNull: true }),
];
const edgeList = [
	makeEdge('root', 'DECLARES_SHARED_NODE', 'actor:sender', {}),
	makeEdge('uc:send', 'HAS_ACTOR', 'actor:sender', { role: 'sends', listPosition: 0 }),
	makeEdge('uc:send', 'HAS_PRIMARY_ACTOR', 'actor:sender', {}),
	makeEdge('uc:send', 'HAS_SUBJECT', 'subj:parcel', { subjectForm: 'ref' }),
	makeEdge('uc:send', 'TRIGGERED_BY', 'usecase:event/send/triggeredBy', { statedInline: true }),
	makeEdge('uc:send', 'INVOKES', 'uc:wrap', { codedNotation: '2', position: 2, listPosition: 1 }),
	makeEdge('uc:send', 'HAS_STEP', 'us:pack', { codedNotation: '1', dependsOnJson: '["2"]', listPosition: 0, statedInline: true }),
	makeEdge('us:pack', 'PERFORMED_BY', 'actor:sender', {}),
	makeEdge('us:pack', 'CONSUMES', 'usecase:ref/BOXES/B1', { role: 'the lid', listPosition: 0, standard: 'BOXES' }),
	makeEdge('uc:send', 'PARENT', 'uc:wrap', { edgeOrigin: 'declared', listPosition: 0 }),
	makeEdge('uc:wrap', 'CHILD', 'uc:send', { edgeOrigin: 'derivedInverse' }),
];
const read = (changes) => {
	const request = { nodeList, edgeList, stableUriPropertyName: 'uri', addStatement, ...changes };
	const { statementByKey, faultList } = readGraphStatements(request);
	return [...statementByKey.keys(), ...faultList];
};

const expectedKeyList = [
	'case|uc:send|/id|"uc:send"',
	'case|uc:send|/shortName|"SEND"',
	'case|uc:send|/longName|"Send a parcel"',
	'case|uc:send|/primaryActor|"Sender"',
	'case|uc:send|/actors/0/identifier|"actor:sender"',
	'case|uc:send|/actors/0/actor|"Sender"',
	'case|uc:send|/actors/0/kind|"human"',
	'case|uc:send|/actors/0/role|"sends"',
	'case|uc:send|/subject/ref|"subj:parcel"',
	'case|uc:send|/triggeredBy/name|"A birthday"',
	'case|uc:send|/relatedUseCases/0/useCase|"uc:wrap"',
	'case|uc:send|/relatedUseCases/0/relationship|"parent"',
	'case|uc:send|/scenario/0/codedNotation|"1"',
	'case|uc:send|/scenario/0/dependsOn/0|"2"',
	'case|uc:send|/scenario/0/story/identifier|"us:pack"',
	'case|uc:send|/scenario/0/story/actor|"actor:sender"',
	'case|uc:send|/scenario/0/story/action|"packs"',
	'case|uc:send|/scenario/0/story/intention|"it is ready"',
	'case|uc:send|/scenario/0/story/consumes/0/role|"the lid"',
	'case|uc:send|/scenario/0/story/consumes/0/kind|"element"',
	'case|uc:send|/scenario/0/story/consumes/0/identifier|"B1"',
	'case|uc:send|/scenario/0/story/consumes/0/standard|"BOXES"',
	'case|uc:send|/scenario/1/codedNotation|"2"',
	'case|uc:send|/scenario/1/invokes|"uc:wrap"',
	'case|uc:wrap|/id|"uc:wrap"',
	'case|uc:wrap|/shortName|"WRAP"',
	'case|uc:wrap|/longName|"Wrap it"',
	'case|uc:wrap|/primaryActor|null',
	'case|uc:wrap|/scenario|[]',
];
checkEqual('the documents', read({}), expectedKeyList);

// --------------------------------------------------
// WHAT THE DOCUMENTS DON'T SAY

const findNew = (changes) => read(changes).filter((statementKey) => !expectedKeyList.includes(statementKey));
checkEqual(
	'a node, an edge and two properties that nothing reads',
	findNew({
		nodeList: [
			...nodeList.filter(({ stableId }) => stableId !== 'actor:sender'),
			makeNode('actor:sender', 'DmeActor', { name: 'Sender', actorKind: 'human', mood: 'good' }),
			makeNode('cond:alone', 'DmeCondition', { name: 'Nobody needs it' }),
		],
		edgeList: [
			...edgeList,
			makeEdge('us:pack', 'ASSUMES', 'cond:alone', {}),
			makeEdge('us:pack', 'CONSUMES', 'subj:parcel', { role: 'it', listPosition: 1, weight: 3 }),
		],
	}),
	[
		'case|uc:send|/scenario/0/story/consumes/1/role|"it"',
		'case|uc:send|/scenario/0/story/consumes/1/kind|"subject"',
		'case|uc:send|/scenario/0/story/consumes/1/ref|"subj:parcel"',
		'unread|node|actor:sender|mood|"good"',
		'unread|node|cond:alone',
		'unread|edge|us:pack ASSUMES cond:alone',
		'unread|edge|us:pack CONSUMES subj:parcel|weight|3',
	],
);
checkEqual(
	'an edge to somebody else than the one named',
	findNew({
		nodeList: [...nodeList, makeNode('actor:thief', 'DmeActor', { name: 'Thief' })],
		edgeList: edgeList.map((edge) => (edge.edgeType === 'PERFORMED_BY' ? { ...edge, toStableId: 'actor:thief' } : edge)),
	}),
	['case|uc:send|/scenario/0/story/actor|"actor:thief"'],
);

checkEqual(
	'an edge back from a use case that nobody named',
	findNew({
		nodeList: [...nodeList, makeNode('uc:burn', 'DmeUseCase', {})],
		edgeList: edgeList.map((edge) => (edge.edgeType === 'CHILD' ? { ...edge, fromStableId: 'uc:burn' } : edge)),
	}).filter((statementKey) => !statementKey.startsWith('case|uc:burn|')),
	['unread|edge|uc:burn CHILD uc:send|edgeOrigin|"derivedInverse"'],
);

checkEqual('the values of a document', listValues({ value: { 'a/b': [1, { c: null }], d: [], e: undefined } }), [
	{ pointer: '/a~1b/0', value: 1 },
	{ pointer: '/a~1b/1/c', value: null },
	{ pointer: '/d', value: [] },
]);

finish();
