'use strict';

// A small sheet, a small structures file and the graph of both, all typed by hand.

const { addSheetStatements } = require('../promotion/addSheetStatements');
const { addStructuresStatements } = require('../promotion/addStructuresStatements');
const makePromotion = require('../../promotion');
const { openGraph } = require('../promotion/openGraph');
const { readItemNodes } = require('../promotion/readItemNodes');
const addStatement = require('../../../../pluginLib/promotion/addStatement');
const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');

const collect = () => {
	const foundList = [];
	const say = (partList, { omittedKind } = {}) =>
		foundList.push(`${omittedKind ? `(${omittedKind}) ` : ''}${partList.join('|')}`);
	return { foundList, say };
};

// --------------------------------------------------
// THE SHEET

const sourceProfile = {
	noOptionSetText: 'None',
	columnList: [
		{ columnName: 'Domain', carriage: 'textList', propertyName: 'domainList' },
		{ columnName: 'Entity', carriage: 'identityEntity' },
		{ columnName: 'Category', carriage: 'identityCategory', propertyName: 'category' },
		{ columnName: 'Element', carriage: 'identityName' },
		{ columnName: 'Definition', carriage: 'description' },
		{ columnName: 'Options', carriage: 'optionSet' },
		{ columnName: 'Ours', carriage: 'membership', propertyName: 'oursFlag' },
		{ columnName: 'Empty', carriage: 'declaredEmpty' },
		{ columnName: 'Post ETL', carriage: 'etlTemplate' },
		{ columnName: 'Any ETL', carriage: 'derivedAnyEtlTemplate' },
		{ columnName: 'URL', carriage: 'omittedRestatedMetadata' },
	],
};
const sheet = collect();
const found = addSheetStatements({
	elementRowList: [
		{ lineNumber: 2, cellList: ['Post', 'Box', 'Looks', 'Colour', 'Its colour ', 'R - Red\nBlue\n', 'x', '', 'Y', 'Y', 'a.org'] },
		{ lineNumber: 3, cellList: ['', 'Box', '', 'Size', '', 'None', 'x', 'oh', '', 'Y', ''] },
		{ lineNumber: 4, cellList: ['', 'Cat', '', 'Name', '', '', '', '', '', '', ''] },
	],
	sourceProfile,
	say: sheet.say,
});
checkEqual('the cells of three rows', sheet.foundList, [
	'entity|Box|declared',
	'element|Box|Looks|Colour|declared',
	'element|Box|Looks|Colour|domainList|Post',
	'element|Box|Looks|Colour|category|Looks',
	'element|Box|Looks|Colour|oursFlag|x',
	'(whitespaceTrimmed) whitespace|2|Definition|"Its colour "',
	'element|Box|Looks|Colour|description|Its colour',
	'element|Box|Looks|Colour|etlTemplate|Post ETL|Y',
	'(derivedColumn) element|Box|Looks|Colour|Any ETL|Y',
	'(restatedMetadataColumn) cell|2|11|a.org',
	'(listTerminator) lastLineFeed|2|Options',
	'element|Box|Looks|Colour|option|R|Red',
	'element|Box|Looks|Colour|option|Blue|Blue',
	'entity|Box|declared',
	'element|Box||Size|declared',
	'element|Box||Size|oursFlag|x',
	'element|Box||Size|Any ETL|Y',
	'element|Box||Size|column 8|oh',
	'(noOptionSetText) element|Box||Size|option|None',
	'(outOfScopeRecord) row|4',
]);

// --------------------------------------------------
// THE STRUCTURES

const section = {
	sectionPath: ['parts'],
	supportKind: 'part',
	perStandardLabel: 'SedmPart',
	identityFieldName: 'number',
	nameFieldName: 'name',
	descriptionFieldName: 'note',
	propertyNameByFieldName: { number: 'partNumber', uses: 'useList' },
	referenceList: [{ fieldName: 'next', targetKind: 'part', locator: 'next' }],
	partSection: {
		listFieldName: 'pieces',
		locator: 'pieceOf',
		identityFieldName: 'name',
		nameFieldName: 'name',
		propertyNameByFieldName: {},
	},
};
const structuresProfile = {
	sectionList: [section],
	optionSetSectionName: 'optionSets',
	omittedPathList: [['_meta'], ['standardEventMilestones', 'proposedElements']],
};
const structures = collect();
addStructuresStatements({
	structures: {
		_meta: { by: 'hand' },
		parts: [{ number: 1, name: 'Lid', uses: ['close'], next: 2, pieces: ['Hinge'] }, { number: 2, name: 'Base' }],
		standardEventMilestones: { proposedElements: [{ name: 'Colour' }, { name: 'Smell' }] },
		optionSets: {
			same: { cedsElementName: 'Colour', values: [{ code: 'R', name: 'Red' }] },
			other: { cedsElementName: 'Size', values: [{ code: 'R', name: 'Red' }] },
			mood: { values: [{ name: 'Good', description: 'Not bad' }] },
		},
	},
	structuresProfile,
	optionLinesByElementName: new Map([['Colour', [['R - Red']]]]),
	elementNames: found.elementNames,
	say: structures.say,
});
const itemStatementList = [
	'item|part|1|declared',
	'item|part|1|number|1',
	'item|part|1|name|Lid',
	'item|part|1|uses|["close"]',
	'item|part|1|reference|next|part|2',
	'item|part|1/Hinge|declared',
	'item|part|1/Hinge|name|Hinge',
	'item|part|1/Hinge|partOf|pieceOf|1',
	'item|part|2|declared',
	'item|part|2|number|2',
	'item|part|2|name|Base',
];
checkEqual('the items, the option sets and what is left out', structures.foundList, [
	...itemStatementList,
	'(restatedOptionSet) optionSet|same|{"cedsElementName":"Colour","values":[{"code":"R","name":"Red"}]}',
	'optionSet|other|{"cedsElementName":"Size","values":[{"code":"R","name":"Red"}]}',
	'optionSet|mood|declared',
	'optionSet|mood|Good|declared',
	'optionSet|mood|Good|description|Not bad',
	'(extractionMetadata) structures|_meta|{"by":"hand"}',
	'(restatedElement) structures|standardEventMilestones.proposedElements|{"name":"Colour"}',
	'structures|standardEventMilestones.proposedElements|{"name":"Smell"}',
]);

// --------------------------------------------------
// THE ITEMS OF A GRAPH

const makeNode = (stableId, role, propertyByName, labels) => ({ stableId, role, propertyByName, labels });
const makeEdge = (fromStableId, edgeType, toStableId, locator) => ({
	...{ fromStableId, edgeType, toStableId },
	propertyByName: { provenanceTier: 'structural', ...(locator && { locator }) },
});
const rootNode = makeNode('root', 'DmeStandardRoot', { version: '1' }, []);

const items = collect();
const itemGraph = openGraph({
	nodeList: [
		rootNode,
		makeNode('lid', 'DmeSupport', { name: 'Lid', partNumber: 1, useList: ['["close"]'] }, ['SedmPart']),
		makeNode('hinge', 'DmeSupport', { name: 'Hinge' }, ['SedmPart']),
		makeNode('base', 'DmeSupport', { name: 'Base', partNumber: 2 }, ['SedmPart']),
		makeNode('text', 'DmeEmbedText', { text: 'Base' }, []),
	],
	edgeList: [
		...['lid', 'hinge', 'base'].map((stableId) => makeEdge('root', 'HAS_SUPPORT', stableId)),
		makeEdge('hinge', 'REFERENCES', 'lid', 'pieceOf'),
		makeEdge('lid', 'REFERENCES', 'base', 'next'),
		makeEdge('text', 'EMBEDS_TEXT_OF', 'base'),
	],
	say: items.say,
});
const { readItemReference } = readItemNodes({ graph: itemGraph, structuresProfile, say: items.say });
itemGraph.referenceList.forEach(readItemReference);
itemGraph.sayWhatIsUnread();
checkEqual('the items say the same from the graph', items.foundList.sort(), [...itemStatementList].sort());

// --------------------------------------------------
// THE ELEMENTS OF A GRAPH

const promotion = makePromotion({ pluginLib: { addStatement, completePromotion: (parts) => parts } });
const nodeList = [
	rootNode,
	makeNode('box', 'DmeClass', { name: 'Box', sedmStableId: 'box' }, []),
	makeNode('colour', 'DmeProperty', { name: 'Colour', category: 'Looks', sedmFlag: 'x', domainList: '["Post","Home"]' }, []),
	makeNode('colours', 'DmeOptionSet', { name: 'Colour' }, []),
	makeNode('red', 'DmeOptionValue', { name: 'Red', code: 'R' }, []),
	makeNode('moods', 'DmeOptionSet', { name: 'mood' }, []),
	makeNode('good', 'DmeOptionValue', { name: 'Good', description: 'Not bad' }, []),
	makeNode('sedm:etlTemplate/Post', 'DmeSupport', { name: 'Post', csvColumnName: 'Post ETL' }, ['SedmEtlTemplate']),
];
const edgeList = [
	makeEdge('root', 'HAS_CLASS', 'box'),
	makeEdge('box', 'HAS_PROPERTY', 'colour'),
	makeEdge('colour', 'HAS_OPTION_SET', 'colours'),
	makeEdge('colours', 'HAS_VALUE', 'red'),
	makeEdge('root', 'HAS_OPTION_SET', 'moods'),
	makeEdge('moods', 'HAS_VALUE', 'good'),
	makeEdge('root', 'HAS_SUPPORT', 'sedm:etlTemplate/Post'),
	makeEdge('colour', 'REFERENCES', 'sedm:etlTemplate/Post', 'etlTemplate'),
];
const expectedList = [
	'entity|Box|declared',
	'element|Box|Looks|Colour|declared',
	'element|Box|Looks|Colour|category|Looks',
	'element|Box|Looks|Colour|sedmFlag|x',
	'element|Box|Looks|Colour|domainList|Post',
	'element|Box|Looks|Colour|domainList|Home',
	'optionSet|mood|declared',
	'element|Box|Looks|Colour|option|R|Red',
	'optionSet|mood|Good|declared',
	'optionSet|mood|Good|description|Not bad',
	'item|etlTemplate|Post|declared',
	'item|etlTemplate|Post|name|Post',
	'item|etlTemplate|Post|csvColumn|Post ETL',
	'element|Box|Looks|Colour|etlTemplate|Post ETL|Y',
];
const readGraph = (graph, check) => promotion.readGraphStatements(graph, (err, result) => check(err, result && [...result.statementByKey.keys()]));

readGraph({ nodeList, edgeList }, (err, keyList) => {
	checkEqual('no fault in the graph', err, '');
	checkEqual('the elements and the option sets', keyList, expectedList);
});
readGraph(
	{
		nodeList: [
			...nodeList.filter(({ stableId }) => stableId !== 'colours'),
			makeNode('colours', 'DmeOptionSet', { name: 'Tint' }, []),
			makeNode('cat', 'DmeClass', { name: 'Cat' }, []),
			makeNode('dog', 'DmeClass', { name: 'Dog', legs: 4 }, []),
		],
		edgeList: [...edgeList, makeEdge('root', 'HAS_CLASS', 'dog'), makeEdge('dog', 'HAS_PROPERTY', 'colour'), makeEdge('red', 'REFERENCES', 'dog', 'near')],
	},
	(err, keyList) =>
		checkEqual(
			'what the source says nothing of',
			keyList.filter((statementKey) => !expectedList.includes(statementKey)),
			['unread|dog HAS_PROPERTY colour', 'entity|Dog|declared', 'unread|colours|name|Tint', 'unread|red REFERENCES dog|near', 'unread|cat', 'unread|dog|legs|4'],
		),
);
readGraph(
	{
		nodeList: [...nodeList, makeNode('cat', 'DmeClass', { name: 'Cat' }, [])],
		edgeList: [...edgeList, makeEdge('box', 'HAS_CLASS', 'cat')],
	},
	(err, keyList) =>
		checkEqual(
			'an entity in an entity',
			keyList.filter((statementKey) => !expectedList.includes(statementKey)),
			['unread|box HAS_CLASS cat', 'unread|cat'],
		),
);
readGraph(
	{ nodeList: [...nodeList, makeNode('box2', 'DmeClass', { name: 'Box' }, [])], edgeList: [...edgeList, makeEdge('root', 'HAS_CLASS', 'box2')] },
	(err) => checkIncludes('two nodes for one entity', err, 'entity|Box|declared is there twice'),
);

finish();
