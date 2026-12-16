'use strict';

const makeReadSource = require('../readSourceStatements');
const makeReadGraph = require('../readGraphStatements');
const { repairRuleName, rowsFileName } = require('../../repairRules.json');
const collectStatements = require('../../../../../../pluginLib/promotion/collectStatements');
const { makeNode, makeEdge, changeNode, compareSides } = require('../../../../../../pluginLib/promotion/test/compareSides');
const { checkEqual, finish } = require('../../../../../../test/testKit');

// --------------------------------------------------
// THE SOURCE. P1 uses the option set OS1, and its table is RefOne. RefTwo is for another property.

const makeValue = (name) =>
	makeNode({ stableId: 'value', role: 'DmeOptionValue', cedsId: 'OV1', rangeOptionSetId: 'OS1', notation: ' one ', name });
const property = makeNode({ stableId: 'property', role: 'DmeProperty', cedsId: 'P1', rangeOptionSetId: 'OS1', name: 'Kind' });
const makeRow = ({ text, tableName = 'RefOne', lineNumber = 7, code = 'one' }) => ({
	tableName,
	code,
	cellByColumnName: { Description: { value: text, lineNumber, statementKind: 'insert' } },
});
const readSource = ({ baseNodeList = [makeValue('Caf�'), property], rowList = [makeRow({ text: 'Café' })] }) =>
	makeReadSource({ collectStatements })({ baseNodeList, rowList, propertyCedsIdListByTableName: { RefOne: ['P1'], RefTwo: ['P2'], RefZero: ['P1'] } });
const listKeys = (request) => [...readSource(request).statementByKey.keys()];

const repairedKeyList = [
	'repaired|value|name|0|text|Café',
	'repaired|value|name|0|damagedText|Caf�',
	`repaired|value|name|0|from|${rowsFileName}:RefOne:Description:7:insert:one`,
];
checkEqual('a repair', listKeys({}), repairedKeyList);

const reasonTable = [
	['no row', { rowList: [] }, 'noIdsReferenceRowByIdJoin'],
	['a row of another table', { rowList: [makeRow({ text: 'Café', tableName: 'RefTwo' })] }, 'noIdsReferenceRowByIdJoin'],
	['another text', { rowList: [makeRow({ text: 'Cafés' })] }, 'idsTextDiffersBeyondTheDamage'],
	['the same damage', { rowList: [makeRow({ text: 'Caf�' })] }, 'idsTextDiffersBeyondTheDamage'],
	['two texts', { rowList: [makeRow({ text: 'Café' }), makeRow({ text: 'Cafè' })] }, 'moreThanOneIdsText'],
];
reasonTable.forEach(([what, request, reason]) => checkEqual(what, listKeys(request), [`unrepaired|value|name|0|${reason}`]));
checkEqual('a damaged property', listKeys({ baseNodeList: [makeNode({ ...property.propertyByName, stableId: 'property', role: 'DmeProperty', name: 'K�' })] }), [
	'unrepaired|property|name|0|notAnOptionValue',
]);
const twoRowList = [makeRow({ text: 'Café', lineNumber: 3 }), makeRow({ text: 'Café', tableName: 'RefZero' }), makeRow({ text: 'Café', lineNumber: 2 })];
checkEqual('the first row by table and line', listKeys({ rowList: twoRowList })[2], `repaired|value|name|0|from|${rowsFileName}:RefOne:Description:2:insert:one`);

// --------------------------------------------------
// THE GRAPH

const graph = {
	nodeList: [
		makeNode({ stableId: 'layer', role: 'DmeLayerRoot', unrepairedTextListText: '[{"stableId":"value","propertyName":"notation","valueOrdinal":0,"reason":"none"}]' }),
		makeNode({
			stableId: 'repair',
			role: 'DmeTextRepair',
			repairedStableId: 'value',
			repairedCedsId: 'OV1',
			repairedPropertyName: 'name',
			repairedValueOrdinal: 0,
			faithfulText: 'Caf�',
			repairedText: 'Café',
			replacementCharacterCount: 1,
			repairSourceFileName: rowsFileName,
			repairSourceLineNumber: 7,
			repairSourceStatementKind: 'insert',
			repairSourceTableName: 'RefOne',
			repairSourceColumnName: 'Description',
			repairSourceCode: 'one',
			repairRuleName,
		}),
	],
	edgeList: [
		makeEdge('layer DECLARES_REPAIR repair'),
		makeEdge('repair REPAIRS_TEXT_OF value', { provenanceTier: 'spec-authoritative', repairedPropertyName: 'name' }),
		makeEdge('base HAS_LAYER layer'),
	],
	endpointByStableId: new Map([
		['value', makeValue('Caf�')],
		['base', makeNode({ stableId: 'base' })],
	]),
};
const compare = (changedGraph) => compareSides({ source: readSource({}), graph: makeReadGraph({ collectStatements })(changedGraph) });
const changeRepair = (changedByName) => compare(changeNode(graph, 'repair', changedByName));

const listedKey = 'unrepaired|value|notation|0|none';
const differenceTable = [
	['only the text that the list adds', compare(graph), [], [listedKey]],
	['a count that is wrong', changeRepair({ replacementCharacterCount: 2 }), [], ['unread|repair|replacementCharacterCount|2', listedKey]],
	['another ID', changeRepair({ repairedCedsId: 'OV2' }), [], ['unread|repair|repairedCedsId|"OV2"', listedKey]],
	['another text', changeRepair({ repairedText: 'Cafe' }), ['repaired|value|name|0|text|Café'], ['repaired|value|name|0|text|Cafe', listedKey]],
	['a repair of two', compare({ ...graph, edgeList: [...graph.edgeList, graph.edgeList[1]] }), [...repairedKeyList].sort(), ['unread|repair|not the repair of one node', listedKey]],
	['a repair of nothing', compare({ ...graph, edgeList: graph.edgeList.filter(({ edgeType }) => edgeType !== 'REPAIRS_TEXT_OF') }), [...repairedKeyList].sort(), ['unread|repair|not the repair of one node', listedKey]],
];
differenceTable.forEach(([what, { faultList, lostList, inventedList }, lost, invented]) =>
	checkEqual(what, [faultList, lostList, inventedList], [[], lost, invented])
);

finish();
