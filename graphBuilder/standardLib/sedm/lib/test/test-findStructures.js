'use strict';

const { findStructures } = require('../graph/findStructures');
const { checkEqual, finish } = require('../../../../test/testKit');

const structuresProfile = {
	sectionList: [
		{
			sectionPath: ['boxes'],
			supportKind: 'box',
			perStandardLabel: 'SedmBox',
			identityFieldName: 'number',
			nameFieldName: 'name',
			descriptionFieldName: 'note',
			propertyNameByFieldName: { number: 'boxNumber', colours: 'colourList' },
			partSection: {
				listFieldName: 'lids',
				locator: 'lidOf',
				perStandardLabel: 'SedmLid',
				identityFieldName: 'name',
				nameFieldName: 'name',
				propertyNameByFieldName: {},
			},
		},
		{
			sectionPath: ['post', 'stamps'],
			supportKind: 'stamp',
			perStandardLabel: 'SedmStamp',
			identityFieldName: 'name',
			nameFieldName: 'name',
			propertyNameByFieldName: {},
			referenceList: [{ fieldName: 'box', targetKind: 'box', locator: 'stuckOn' }],
		},
	],
	optionSetSectionName: 'optionSets',
	omittedPathList: [['about'], ['post', 'description']],
};
const find = (structures) => findStructures({ structures: { boxes: [], post: { stamps: [] }, ...structures }, structuresProfile });

const good = find({
	about: 'left out',
	optionSets: {},
	boxes: [{ number: 7, name: 'Big', note: 'For books.', colours: ['Red'], lids: ['Flat lid'] }],
	post: { description: 'left out', stamps: [{ name: 'Blue', box: 7 }, { name: 'Loose' }] },
});
checkEqual('no faults', good.faultList, []);
checkEqual('an item, its part, and two that stand deeper', good.itemList, [
	{
		stableId: 'sedm:box/7',
		perStandardLabel: 'SedmBox',
		name: 'Big',
		description: 'For books.',
		path: 'box.7',
		owningName: undefined,
		carriedProperties: { boxNumber: 7, colourList: '["Red"]' },
		referenceList: [],
		place: 'boxes[0]',
	},
	{
		stableId: 'sedm:box/7/Flat%20lid',
		perStandardLabel: 'SedmLid',
		name: 'Flat lid',
		description: undefined,
		path: 'box.7.Flat lid',
		owningName: 'Big',
		carriedProperties: {},
		referenceList: [{ locator: 'lidOf', toStableId: 'sedm:box/7' }],
		place: 'boxes[0].lids[0]',
	},
	{
		stableId: 'sedm:stamp/Blue',
		perStandardLabel: 'SedmStamp',
		name: 'Blue',
		description: undefined,
		path: 'stamp.Blue',
		owningName: undefined,
		carriedProperties: {},
		referenceList: [{ locator: 'stuckOn', toStableId: 'sedm:box/7' }],
		place: 'post.stamps[0]',
	},
	{
		stableId: 'sedm:stamp/Loose',
		perStandardLabel: 'SedmStamp',
		name: 'Loose',
		description: undefined,
		path: 'stamp.Loose',
		owningName: undefined,
		carriedProperties: {},
		referenceList: [],
		place: 'post.stamps[1]',
	},
]);

checkEqual(
	'what the profile does not know, at every depth',
	find({ news: [], post: { stamps: [], price: 3 }, boxes: [{ number: 1, name: 'Big', weight: 2 }] }).faultList,
	['the structures: news', 'post: price', 'boxes[0]: weight'].map((text) =>
		text.replace(/: (.+)$/, ": structuresProfile.json doesn't say what $1 is"),
	),
);

finish();
