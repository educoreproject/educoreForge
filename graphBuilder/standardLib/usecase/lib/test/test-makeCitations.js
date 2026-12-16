'use strict';

const { makeCitations } = require('../graph/makeCitations');
const { makeDraft } = require('../graph/makeDraft');
const { checkEqual, finish } = require('../../../../test/testKit');

const resolutionRegistry = {
	BOXES: { anchor: 'graph', shorthandPattern: '^B[0-9]+$', shorthandExpansion: 'https://boxes.org/{id}' },
	STAMPS: { anchor: 'document', shorthandPattern: null, shorthandExpansion: null },
};
const cite = (citationList, edgeType) => {
	const draft = makeDraft();
	const { addCitations } = makeCitations({ resolutionRegistry, draft });
	addCitations({ citationList, edgeType, fromStableId: 'uc:post', ownIdStart: 'post/needs', place: 'post.json.needs' });
	return draft.finish();
};

// --------------------------------------------------
// EVERY KIND

const all = cite([
	{ kind: 'element', standard: 'BOXES', identifier: 'B12', role: 'short' },
	{ kind: 'element', standard: 'BOXES', identifier: 'https://boxes.org/Lid', name: ' Lid ', role: 'long' },
	{ kind: 'standard-wholesale', standard: 'STAMPS', role: 'whole' },
	{ kind: 'element', standard: null, identifier: 'orphan:glue', name: 'Glue', linkageStatus: 'orphan', role: 'no home' },
	{ kind: 'artifact', name: 'A letter', origin: 'ours', role: 'made' },
	{ kind: 'artifact', name: 'A letter', origin: 'ours', role: 'made again' },
]);
checkEqual('no faults', all.faultList, []);
checkEqual('the nodes', all.nodeList.map(({ place, searchParts, ...node }) => node), [
	{
		stableId: 'usecase:ref/BOXES/B12',
		role: 'DmeExternalReference',
		carriedProperties: {
			referenceKind: 'element',
			citedStandard: 'BOXES',
			citedIdentifier: 'B12',
			citedStableId: 'https://boxes.org/B12',
			resolutionAnchor: 'graph',
			linkageStatus: 'linked',
		},
	},
	{
		stableId: 'usecase:ref/BOXES/Lid',
		role: 'DmeExternalReference',
		name: 'Lid',
		carriedProperties: {
			referenceKind: 'element',
			citedStandard: 'BOXES',
			citedIdentifier: 'https://boxes.org/Lid',
			citedStableId: 'https://boxes.org/Lid',
			resolutionAnchor: 'graph',
			linkageStatus: 'linked',
		},
	},
	{
		stableId: 'usecase:ref/STAMPS',
		role: 'DmeExternalReference',
		name: 'STAMPS',
		carriedProperties: { referenceKind: 'standardWholesale', citedStandard: 'STAMPS', resolutionAnchor: 'document' },
	},
	{
		stableId: 'orphan:glue',
		role: 'DmeDataReference',
		name: 'Glue',
		carriedProperties: { referenceKind: 'orphan', citedIdentifier: 'orphan:glue', linkageStatus: 'orphan' },
	},
	{
		stableId: 'usecase:artifact/post/needs.4',
		role: 'DmeDataReference',
		name: 'A letter',
		carriedProperties: { referenceKind: 'artifact', origin: 'ours' },
	},
]);
checkEqual('the edges', all.edgeList.map(({ edgeType, toStableId }) => `${edgeType} ${toStableId}`), [
	'REQUIRES usecase:ref/BOXES/B12',
	'REQUIRES usecase:ref/BOXES/Lid',
	'REQUIRES_STANDARD usecase:ref/STAMPS',
	'REQUIRES_ORPHAN orphan:glue',
	'REQUIRES_ARTIFACT usecase:artifact/post/needs.4',
	'REQUIRES_ARTIFACT usecase:artifact/post/needs.4',
]);
const saidOnEdge = (listPosition) => JSON.parse(JSON.stringify(all.edgeList[listPosition].edgeProperties));
checkEqual('the words of the citation', saidOnEdge(1), { role: 'long', listPosition: 1, name: ' Lid ', standard: 'BOXES' });
checkEqual('an orphan has no standard', saidOnEdge(3), {
	role: 'no home',
	listPosition: 3,
	name: 'Glue',
	linkageStatus: 'orphan',
	standardIsNull: true,
});
checkEqual('the name of an artifact is on its node only', saidOnEdge(4), { role: 'made', listPosition: 4 });

const ownData = cite([{ kind: 'subject', ref: 'subj:parcel' }, { kind: 'intermediate', identifier: 'intermediate:list' }], 'CONSUMES');
checkEqual(
	'a subject is made elsewhere',
	[ownData.nodeList.map(({ stableId }) => stableId), ownData.edgeList.map(({ edgeType, toStableId }) => `${edgeType} ${toStableId}`)],
	[['intermediate:list'], ['CONSUMES subj:parcel', 'CONSUMES intermediate:list']],
);

// --------------------------------------------------
// FAULTS

checkEqual(
	'what nobody knows',
	cite([{ kind: 'element', standard: 'CARDS', identifier: 'x' }, { kind: 'rumour' }]).faultList,
	[
		'post.json.needs.0: nobody has said how to cite the standard CARDS',
		'post.json.needs.1: nobody has said how to cite the kind rumour',
	],
);

finish();
