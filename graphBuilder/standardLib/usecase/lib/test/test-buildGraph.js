'use strict';

// Two small use cases that share a story, typed by hand.

const { addRelatedUseCases } = require('../graph/addRelatedUseCases');
const { addUseCase } = require('../graph/addUseCase');
const { findPrerequisites } = require('../graph/findPrerequisites');
const { findUnknownFields } = require('../graph/findUnknownFields');
const { makeCitations } = require('../graph/makeCitations');
const { makeDraft } = require('../graph/makeDraft');
const { makeSharedThings } = require('../graph/makeSharedThings');
const { checkEqual, finish } = require('../../../../test/testKit');

const sender = { identifier: 'actor:sender', actor: 'Sender', kind: 'human', role: 'sends', interest: 'arrival' };
const packing = {
	id: 'uc:packing',
	shortName: 'PACK',
	longName: 'Pack a parcel',
	primaryActor: 'actor:sender',
	actors: [sender],
	interestedParties: [{ party: 'Post', kind: 'organisation', interest: 'weight' }],
	subject: { identifier: 'subj:parcel', name: 'The parcel', constituents: ['subj:lid'] },
	triggeredBy: { name: 'A birthday' },
	assumes: [{ identifier: 'cond:has-box', statement: 'There is a box' }],
	guarantees: [{ role: 'success', condition: { statement: 'It is closed' } }],
	valueDrivers: [{ valueDriver: { identifier: 'vd:joy', title: 'Joy', motivation: 'Why not' } }],
	relatedUseCases: [{ useCase: 'uc:sending', relationship: 'parent' }],
	scenario: [
		{
			codedNotation: '1',
			kind: 'main',
			story: {
				identifier: 'us:fill',
				actor: 'actor:sender',
				action: 'fills the box',
				intention: 'it is full',
				serves: [{ ref: 'vd:joy' }],
				produces: [{ kind: 'intermediate', identifier: 'intermediate:full-box', role: 'the box' }],
				resources: [{ title: 'How to', url: 'https://x.org' }],
			},
		},
		{
			codedNotation: '2a',
			kind: 'extension',
			branchesFrom: '1',
			dependsOn: ['1'],
			story: {
				actor: 'The parcel',
				action: 'closes',
				intention: 'it stays shut',
				consumes: [{ kind: 'intermediate', identifier: 'intermediate:full-box', role: 'the box' }],
			},
		},
	],
};
const sending = {
	id: 'uc:sending',
	shortName: 'SEND',
	longName: 'Send a parcel',
	primaryActor: null,
	actors: [sender],
	subject: { ref: 'subj:parcel' },
	triggeredBy: { name: 'It is packed' },
	assumes: [{ ref: 'cond:has-box' }],
	scenario: [{ codedNotation: '1', story: { ref: 'us:fill' } }, { codedNotation: '2', invokes: 'uc:packing' }],
};

const build = (...documentList) => {
	const useCaseList = documentList.map((document) => ({ sourceFileName: `${document.shortName}.json`, document }));
	const draft = makeDraft();
	const { addSharedThing } = makeSharedThings({ useCaseList, draft });
	const { addCitations } = makeCitations({ resolutionRegistry: {}, draft });
	useCaseList.forEach((useCase) => addUseCase({ ...useCase, formatVersion: '1', draft, addSharedThing, addCitations }));
	addRelatedUseCases({ useCaseList, draft });
	return draft.finish();
};

// --------------------------------------------------
// THE GRAPH

// The one that refers comes first, so what it refers to is only said later.
const { nodeList, edgeList, faultList } = build(sending, packing);
checkEqual('no faults', faultList, []);
checkEqual(
	'every edge',
	edgeList.map(({ fromStableId, edgeType, toStableId }) => `${fromStableId} ${edgeType} ${toStableId}`),
	[
		'uc:sending HAS_ACTOR actor:sender',
		'uc:sending HAS_SUBJECT subj:parcel',
		'uc:sending TRIGGERED_BY usecase:event/sending/triggeredBy',
		'uc:sending ASSUMES cond:has-box',
		'us:fill PERFORMED_BY actor:sender',
		'uc:sending HAS_STEP us:fill',
		'uc:sending INVOKES uc:packing',
		'uc:packing HAS_ACTOR actor:sender',
		'uc:packing HAS_INTERESTED_PARTY usecase:actor/packing/interestedParties.0',
		'uc:packing HAS_PRIMARY_ACTOR actor:sender',
		'uc:packing HAS_SUBJECT subj:parcel',
		'subj:parcel HAS_CONSTITUENT subj:lid',
		'uc:packing TRIGGERED_BY usecase:event/packing/triggeredBy',
		'uc:packing ASSUMES cond:has-box',
		'uc:packing GUARANTEES usecase:condition/packing/guarantees.0',
		'uc:packing ALIGNS_WITH vd:joy',
		'us:fill SERVES vd:joy',
		'us:fill PRODUCES intermediate:full-box',
		'us:fill HAS_RESOURCE usecase:resource/packing/step.1.resources.0',
		'usecase:story/packing/step.2a ACTS_ON subj:parcel',
		'usecase:story/packing/step.2a CONSUMES intermediate:full-box',
		'uc:packing HAS_STEP us:fill',
		'uc:packing HAS_STEP usecase:story/packing/step.2a',
		'uc:packing PARENT uc:sending',
		'uc:sending CHILD uc:packing',
	],
);

const findNode = (wanted) => nodeList.find(({ stableId }) => stableId === wanted);
const findEdge = (wantedType, from, to) =>
	edgeList.find(({ edgeType, fromStableId, toStableId }) => edgeType === wantedType && fromStableId === from && toStableId === to);
const withoutUndefined = (found) => JSON.parse(JSON.stringify(found));

checkEqual('a story that was only referred to at first', findNode('us:fill'), {
	stableId: 'us:fill',
	role: 'DmeUserStory',
	name: 'fills the box',
	searchParts: { actorName: 'Sender' },
	carriedProperties: { intention: 'it is full', actorToken: 'actor:sender' },
	place: 'SEND.json.scenario.0.story',
});
checkEqual(
	'the kind of a party is on the edge',
	findEdge('HAS_INTERESTED_PARTY', 'uc:packing', 'usecase:actor/packing/interestedParties.0').edgeProperties,
	{ interest: 'weight', partyKind: 'organisation', listPosition: 0 },
);
checkEqual(
	'a branch, with what it needs',
	withoutUndefined(findEdge('HAS_STEP', 'uc:packing', 'usecase:story/packing/step.2a').edgeProperties),
	{
		codedNotation: '2a',
		position: 2,
		listPosition: 1,
		kind: 'extension',
		effectiveKind: 'extension',
		branchesFrom: '1',
		dependsOnJson: '["1"]',
		derivedPrerequisiteListJson: '["1"]',
		statedInline: true,
	},
);
checkEqual('a step that is only another use case', withoutUndefined(findEdge('INVOKES', 'uc:sending', 'uc:packing').edgeProperties), {
	codedNotation: '2',
	position: 2,
	listPosition: 1,
	effectiveKind: 'main',
	derivedPrerequisiteListJson: '[]',
});
checkEqual(
	'the edge back says that it was derived',
	[findEdge('PARENT', 'uc:packing', 'uc:sending'), findEdge('CHILD', 'uc:sending', 'uc:packing')].map(
		({ edgeProperties }) => edgeProperties.edgeOrigin,
	),
	['declared', 'derivedInverse'],
);
checkEqual(
	'and is not added when the other says it itself',
	build({ ...sending, relatedUseCases: [{ useCase: 'uc:packing', relationship: 'child' }] }, packing)
		.edgeList.filter(({ edgeType }) => ['PARENT', 'CHILD'].includes(edgeType))
		.map(({ edgeProperties }) => edgeProperties.edgeOrigin),
	['declared', 'declared'],
);
checkEqual(
	'what comes before what',
	findPrerequisites({
		stepList: [
			{ codedNotation: '1', produces: [{ kind: 'element', identifier: 'x' }] },
			{ codedNotation: '2', consumes: [{ kind: 'element', identifier: 'x' }], produces: [{ kind: 'element', identifier: 'x' }] },
			{ codedNotation: '3', consumes: [{ kind: 'artifact', identifier: 'x' }] },
		],
	}),
	[[], ['1'], []],
);

// --------------------------------------------------
// FAULTS

const faultsOf = (changes) => build(sending, { ...packing, ...changes }).faultList;
checkEqual('nobody says what it is', faultsOf({ triggeredBy: { ref: 'event:rain' } }), [
	'PACK.json.triggeredBy: no use case says what the event event:rain is',
]);
checkEqual('two say different things', faultsOf({ assumes: [...packing.assumes, { identifier: 'cond:has-box', statement: 'No box' }] }), [
	'PACK.json: another use case says something else of the condition cond:has-box',
]);
checkEqual('a stranger', faultsOf({ primaryActor: 'actor:thief' }), [
	'PACK.json.primaryActor: actor:thief is neither an actor nor an interested party of this use case',
]);
checkEqual(
	'a stranger in a story, and a step that says nothing',
	faultsOf({
		scenario: [
			packing.scenario[0],
			{ codedNotation: '2', story: { actor: 'Thief', action: 'steals', intention: 'to have' } },
			{ codedNotation: '3' },
		],
	}),
	[
		'PACK.json.scenario.1.story: Thief is neither in the cast of this use case nor its subject',
		'PACK.json.scenario.2: a step needs a story or a use case that it invokes',
	],
);
checkEqual(
	'a story without an actor, and a party without an identifier',
	faultsOf({ scenario: [...packing.scenario, { codedNotation: '3', story: { action: 'falls', intention: 'to land' } }] }),
	['PACK.json.scenario.2.story: undefined is neither in the cast of this use case nor its subject'],
);
checkEqual('more than a ref', faultsOf({ triggeredBy: { ref: 'cond:has-box', name: 'A storm' } }).slice(0, 1), [
	'PACK.json.triggeredBy: beside the ref to cond:has-box nothing else can be said of the event',
]);
checkEqual('an unknown relationship', faultsOf({ relatedUseCases: [{ useCase: 'uc:sending', relationship: 'cousin' }] }), [
	'PACK.json.relatedUseCases.0: nobody has said what the relationship cousin means',
]);

checkEqual('known fields', findUnknownFields({ found: packing, kind: 'useCase', place: 'PACK' }), []);
checkEqual(
	'fields that the graph has no place for',
	findUnknownFields({
		found: { ...packing, mood: 'good', scope: { name: 'All' }, actors: [sender, { ...sender, age: 7 }] },
		kind: 'useCase',
		place: 'PACK',
	}),
	['PACK.actors.1.age', 'PACK.mood', 'PACK.scope.name'].map((place) => `${place}: a field that the graph has no place for`),
);
checkEqual(
	'what can be said of a citation depends on its kind',
	findUnknownFields({
		found: [
			{ kind: 'artifact', name: 'Letter', origin: 'ours' },
			{ kind: 'element', identifier: 'B12', origin: 'ours' },
			{ kind: 'standard-wholesale', standard: 'BOXES', identifier: 'B12' },
		],
		kind: 'citation',
		place: 'needs',
	}),
	['needs.1.origin', 'needs.2.identifier'].map((place) => `${place}: a field that the graph has no place for`),
);

finish();
