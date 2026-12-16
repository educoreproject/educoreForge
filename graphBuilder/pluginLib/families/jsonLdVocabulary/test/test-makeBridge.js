'use strict';

// Two files of a made-up vocabulary. Each names terms of the other.

const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');
const makeBridge = require('../makeBridge');

const bridgeFacts = {
	pairingList: [
		{ pairingName: 'structure', sourceStandardKey: 'small' },
		{ pairingName: 'same', sourceStandardKey: 'small', statedTargetStart: 'big:' },
	],
};
const pluginLib = { makeListedBridge: ({ changes }) => changes };
const { findStatedLinks } = makeBridge({ pluginLib })({ bridgeFacts, subjectIdListByFileName: {} });

const makeBlock = (referenceListById) => ({
	nodeByStableId: new Map(
		Object.entries(referenceListById).map(([stableId, referenceList]) => [
			stableId,
			{
				stableId,
				propertyByName: { uri: `http://x.org/${stableId}`, crossRefs: JSON.stringify(referenceList) },
			},
		]),
	),
});

const find = ({ pairingName, matchBasis, small, big }) => {
	let outcome;
	const blockByStandardKey = { small: makeBlock(small), big: makeBlock(big) };
	const pairing = { pairingName, matchBasis, targetStandardKey: 'big' };
	findStatedLinks({ pairing, blockByStandardKey }, (err, result) => {
		outcome = { err, linkList: result && result.statedLinkList };
	});
	return outcome;
};

const small = {
	'small:size': [
		{ raw: 'xsd:integer', locator: 'schema:rangeIncludes' },
		{ raw: 'big:Box', locator: 'schema:domainIncludes' },
		{ raw: 'big:extent', locator: 'owl:equivalentProperty' },
		{ raw: 'other:extent', locator: 'owl:equivalentProperty' },
	],
	'small:Lid': [],
};
const big = {
	'big:Box': [{ raw: 'small:size', locator: 'meta:domainFor' }],
	'big:top': [{ raw: 'http://x.org/small:Lid', locator: 'schema:rangeIncludes' }],
	'big:extent': [],
};

const describe = (link) => [link.subjectStableId, link.edgeType, link.direction, link.statedTarget, link.foundAt];
checkEqual(
	'structure, from both files, by stableId and by uri. The data type is left out',
	find({ pairingName: 'structure', matchBasis: 'structural', small, big }).linkList.map(describe),
	[
		['small:size', 'HAS_PROPERTY', 'targetToSource', 'big:Box', 'schema:domainIncludes'],
		['small:Lid', 'REFERENCES', 'targetToSource', 'big:top', 'schema:rangeIncludes'],
		['small:size', 'HAS_PROPERTY', 'targetToSource', 'big:Box', 'meta:domainFor'],
	],
);
checkEqual('correspondences to this target only', find({ pairingName: 'same', matchBasis: 'declared', small, big }).linkList, [
	{
		subjectStableId: 'small:size',
		statedTarget: 'big:extent',
		sourcePredicate: 'owl:equivalentProperty',
		foundAt: 'crossRefCorrespondenceChannel:2',
	},
]);

const odd = { 'big:Box': [{ raw: 'small:size', locator: 'odd:like' }] };
checkIncludes(
	'a locator in neither list',
	find({ pairingName: 'structure', matchBasis: 'structural', small, big: odd }).err,
	'big:Box: the family table has no row for the locator odd:like',
);

finish();
