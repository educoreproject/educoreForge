'use strict';

const { findCitedElements } = require('../findCitedElements');
const { checkEqual, finish } = require('../../../../test/testKit');

const citationRuleList = [
	{ targetStandardKey: 'boxes', citedStandard: 'BOXES', addressStart: 'https://boxes.org/', statedTargetStart: 'box:' },
	{ targetStandardKey: 'cards', citedStandard: 'CARDS', addressStart: '', statedTargetStart: '' },
];
const makeReference = (stableId, citedStandard, citedStableId, changes) => ({
	stableId,
	propertyByName: {
		referenceKind: 'element',
		resolutionAnchor: 'graph',
		linkageStatus: 'linked',
		citedStandard,
		citedIdentifier: 'as written',
		citedStableId,
		...changes,
	},
});
const referenceList = [
	makeReference('r1', 'BOXES', 'https://boxes.org/Lid'),
	makeReference('r2', 'CARDS', 'cards:ace'),
	makeReference('r3', 'BOXES', undefined, { referenceKind: 'standardWholesale' }),
	makeReference('r4', 'STAMPS', 'stamp', { resolutionAnchor: 'document' }),
	makeReference('r5', 'BOXES', 'https://boxes.org/Hinge', { linkageStatus: 'proposed' }),
];
const find = (targetStandardKey, extraList = []) =>
	findCitedElements({ referenceList: [...referenceList, ...extraList], citationRuleList, targetStandardKey });

checkEqual('only its own, stated as the target reads it', find('boxes'), {
	err: '',
	statedLinkList: [
		{ subjectStableId: 'r1', statedTarget: 'box:Lid', sourcePredicate: 'edc:cites', foundAt: 'citationChannel:0' },
	],
});
checkEqual('an ID that is stated as it is', find('cards').statedLinkList.map(({ statedTarget }) => statedTarget), ['cards:ace']);
checkEqual('a standard without a rule', find('boxes', [makeReference('r6', 'COINS', 'coin')]).err, "r6: there is no rule for COINS's as written");
checkEqual('an address elsewhere', find('cards', [makeReference('r7', 'BOXES', 'http://x.org/Lid')]).err, "r7: there is no rule for BOXES's as written");

finish();
