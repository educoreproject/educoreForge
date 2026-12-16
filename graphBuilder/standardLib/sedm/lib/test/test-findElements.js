'use strict';

const { findElements } = require('../graph/findElements');
const { checkEqual, finish } = require('../../../../test/testKit');

const sourceProfile = {
	elementFileName: 'typed.csv',
	usedTemplateMark: 'Y',
	noOptionSetText: 'None',
	optionLinePattern: '^(.+?)\\s+-\\s+(.+)$',
	columnList: [
		{ columnName: 'Domain', carriage: 'textList', propertyName: 'domainList' },
		{ columnName: 'Entity', carriage: 'identityEntity' },
		{ columnName: 'Category', carriage: 'identityCategory', propertyName: 'category' },
		{ columnName: 'Name', carriage: 'identityName' },
		{ columnName: 'Definition', carriage: 'description' },
		{ columnName: 'Options', carriage: 'optionSet' },
		{ columnName: 'SEDM', carriage: 'membership', propertyName: 'sedmFlag' },
		{ columnName: 'Post ETL', carriage: 'etlTemplate' },
		{ columnName: 'Notes', carriage: 'omittedRestatedMetadata' },
		{ columnName: '', carriage: 'declaredEmpty' },
	],
};
const find = (cellTable) =>
	findElements({ elementRowList: cellTable.map((cellList, index) => ({ lineNumber: index + 2, cellList })), sourceProfile });

// --------------------------------------------------
// GOOD ROWS

const good = find([
	['Post', 'Big Box', '', ' Colour ', 'Its colour.', 'R - Red \n  Light - Blue - ish\nNone\n', 'x', 'Y', 'note', ''],
	['Home', 'Big Box', '', 'Colour', 'Its colour.', 'R - Red\nLight - Blue - ish\nNone', 'x', 'Y', 'other note', ''],
	['Post', 'Big Box', 'Lid', 'Colour', '', 'None', 'x', '', '', ''],
	['Post', 'Big Box', '', 'Weight', '', '', ' ', '', '', ''],
]);
checkEqual('no faults', good.faultList, []);
checkEqual('two rows are one element, and a row without SEDM is none', good.elementList, [
	{
		stableId: 'sedm:entity/Big%20Box/element/Colour',
		origin: 'typed.csv, line 2, 3',
		entityName: 'Big Box',
		elementName: 'Colour',
		path: 'Big Box / Colour',
		description: 'Its colour.',
		carriedProperties: { sedmFlag: 'x', domainList: '["Post","Home"]' },
		templateNameList: ['Post ETL'],
		optionList: [
			{ code: 'R', name: 'Red' },
			{ code: 'Light', name: 'Blue - ish' },
			{ code: 'None', name: 'None' },
		],
	},
	{
		stableId: 'sedm:entity/Big%20Box/category/Lid/element/Colour',
		origin: 'typed.csv, line 4',
		entityName: 'Big Box',
		elementName: 'Colour',
		path: 'Big Box / Lid / Colour',
		description: undefined,
		carriedProperties: { sedmFlag: 'x', category: 'Lid', domainList: '["Post"]' },
		templateNameList: [],
		optionList: [],
	},
]);

// --------------------------------------------------
// FAULTS

checkEqual(
	'rows that differ',
	find([
		['', 'Box', '', 'Colour', 'One.', '', 'x', '', '', ''],
		['', 'Box', '', 'Colour', 'Two.', '', 'x', '', '', ''],
	]).faultList,
	['typed.csv, line 2, 3: rows of one element differ in Definition: "One." and "Two."'],
);
checkEqual(
	'another mark, no name, and an empty column that is not',
	find([['', 'Box', '', '', '', '', 'x', 'maybe', '', 'new']]).faultList,
	[
		'typed.csv, line 2: column 10 was always empty, and nobody has said what it means',
		'typed.csv, line 2: an element needs an entity and a name',
		'typed.csv, line 2: Post ETL is maybe, and it can only be Y or empty',
	],
);

finish();
