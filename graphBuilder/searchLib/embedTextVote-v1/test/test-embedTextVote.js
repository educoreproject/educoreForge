'use strict';

// The search on two small standards with vectors of two numbers, so every cosine can be checked by hand.

const makeSearch = require('../search');
const neighbourVote = require('../neighbourVote.json');
const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');

const vectorById = {
	east: [1, 0],
	nearEast: [0.9, 0.1],
	north: [0, 1],
	nearNorth: [0.1, 0.9],
	between: [1, 1],
};
const getVectorList = ({ vectorIdList }, callback) =>
	callback(
		'',
		vectorIdList
			.filter((vectorId) => vectorById[vectorId])
			.map((vectorId) => ({
				vectorId,
				vectorBuffer: Buffer.from(Float32Array.from(vectorById[vectorId]).buffer),
			})),
	);

const makeBlock = ({ subject, nodeList, edgeList }) => ({
	subject,
	header: { embeddingModelVersion: 'made-model' },
	nodeByStableId: new Map(
		nodeList.map(([stableId, role, embeddingRef, propertyByName = {}]) => [
			stableId,
			{ stableId, role, labels: [role], embeddingRef, propertyByName },
		]),
	),
	edgeList: edgeList.map(([fromStableId, edgeType, toStableId]) => ({
		fromStableId,
		edgeType,
		toStableId,
	})),
});

// --------------------------------------------------
// TWO SMALL STANDARDS

const sourceBlock = makeBlock({
	subject: 'source',
	nodeList: [
		['sClass', 'DmeClass'],
		['sOne', 'DmeProperty', undefined, { parentId: 'sClass' }],
		['sMute', 'DmeProperty', undefined, { parentId: 'sClass' }],
		['sTwo', 'DmeProperty', undefined, { parentId: 'sClass' }],
		['sClassText', 'DmeEmbedText', 'nearNorth'],
		['sTwoText', 'DmeEmbedText', 'between'],
		['sOneText', 'DmeEmbedText', 'nearEast'],
	],
	edgeList: [
		['sClassText', 'EMBEDS_TEXT_OF', 'sClass'],
		['sOneText', 'EMBEDS_TEXT_OF', 'sOne'],
		['sOneText', 'EMBEDS_TEXT_OF', 'sTwo'],
		['sTwoText', 'EMBEDS_TEXT_OF', 'sTwo'],
	],
});

const makeCard = (stableId, embeddingRef) => [
	stableId,
	'HubReference',
	embeddingRef,
	{ referenceTier: 'property' },
];
const targetBlock = makeBlock({
	subject: 'target',
	nodeList: [
		['hub', 'HubDefinition', undefined, { hubName: 'made' }],
		['tEastClass', 'DmeClass'],
		['tNorthClass', 'DmeClass'],
		['tBegin', 'DmeProperty'],
		['tEnd', 'DmeProperty'],
		['tBeginText', 'DmeEmbedText', 'east'],
		['tEndText', 'DmeEmbedText', 'nearNorth'],
		['tNorthText', 'DmeEmbedText', 'north'],
		makeCard('card1', 'east'),
		makeCard('card2', 'between'),
		makeCard('card3', 'north'),
	],
	edgeList: [
		['tBeginText', 'EMBEDS_TEXT_OF', 'tBegin'],
		['tEndText', 'EMBEDS_TEXT_OF', 'tEnd'],
		['tNorthText', 'EMBEDS_TEXT_OF', 'tNorthClass'],
		['card1', 'HAS_MADE_PROPERTY', 'tBegin'],
		['card1', 'HAS_MADE_DOMAIN', 'tEastClass'],
		['card2', 'HAS_MADE_PROPERTY', 'tBegin'],
		['card2', 'HAS_MADE_DOMAIN', 'tNorthClass'],
		['card3', 'HAS_MADE_PROPERTY', 'tEnd'],
		['card3', 'HAS_MADE_DOMAIN', 'tNorthClass'],
	],
});

const search = makeSearch({});
const plainSettings = { hitsPerText: 5, minScore: 0.3, k: 5, neighbourVote: null };
const candidatesWith = (changes, requestChanges = {}) => {
	let outcome;
	search.findCandidates(
		{
			searchSettings: { ...plainSettings, ...changes },
			elementStableIdList: ['sOne', 'sTwo', 'sMute', 'sClass'],
			sourceBlock,
			targetBlock,
			getVectorList,
			...requestChanges,
		},
		(err, result) => {
			outcome = { err, ...result };
		},
	);
	return outcome;
};

// --------------------------------------------------
// THE CANDIDATES

const plain = candidatesWith({}).candidateListByStableId;
checkEqual('the best card first, the far property not at all', plain.sOne, ['card1', 'card2']);
checkEqual('an element without a text', plain.sMute, []);
checkEqual('a card reached only by its class is no candidate', plain.sClass, ['card3']);
checkEqual('two texts give two votes', plain.sTwo, ['card2', 'card1', 'card3']);
checkEqual(
	'a vote for its class makes up for a text',
	candidatesWith({ neighbourVote }).candidateListByStableId.sTwo,
	['card2', 'card3', 'card1'],
);
checkEqual('no more than k', candidatesWith({ k: 1 }).candidateListByStableId.sOne, ['card1']);
checkEqual('a lower floor admits more', candidatesWith({ minScore: 0 }).candidateListByStableId.sOne, [
	'card1',
	'card2',
	'card3',
]);
checkEqual(
	'the neighbours name the north class, so its card comes first',
	candidatesWith({ neighbourVote }).candidateListByStableId.sOne,
	['card2', 'card1'],
);

// --------------------------------------------------
// FAULTS

const missing = candidatesWith({}, { getVectorList: (request, callback) => callback('', []) });
checkIncludes('a vector that is missing', missing.err, 'is missing or all zero');
const otherModel = { ...targetBlock, header: { embeddingModelVersion: 'another' } };
checkIncludes('two models', candidatesWith({}, { targetBlock: otherModel }).err, 'made-model');

const methodOf = (searchSettings) => {
	let outcome;
	search.describeSearch({ searchSettings }, (err, result) => {
		outcome = err || result.mappingMethod;
	});
	return outcome;
};
checkEqual('its method', methodOf(plainSettings), 'semapv:SemanticSimilarityThresholdMatching');
checkEqual(
	'with neighbours',
	methodOf({ ...plainSettings, neighbourVote: { ...neighbourVote } }),
	'semapv:CompositeMatching',
);
checkIncludes('an unknown setting', methodOf({ ...plainSettings, speed: 1 }), "'speed'");
checkIncludes('a missing one', methodOf({ hitsPerText: 5, minScore: 0.3, neighbourVote: null }), "'k'");
checkTrue('k is a count', methodOf({ ...plainSettings, k: 0 }).includes("'k'"));

finish();
