'use strict';

const { checkEqual, finish } = require('../../../../../../test/testKit');
const { findDamagedTexts } = require('../findDamagedTexts');
const makeFindRepair = require('../makeFindRepair');
const makeRepairGraph = require('../makeRepairGraph');

// One property, P1, uses an option set with two values. Its table is RefOne. RefTwo is for another property.

const makeNode = ({ stableId, role, labels = [], ...propertyByName }) => ({ stableId, role, labels, propertyByName });
const nodeList = [
	makeNode({ stableId: 'value2', role: 'DmeOptionValue', cedsId: 'OV2', notation: ' two ', name: 'Caf�', definition: ['ok', 'S�'] }),
	makeNode({ stableId: 'value1', role: 'DmeOptionValue', cedsId: 'OV1', notation: 'one', name: 'A�b', path: 'A�b' }),
	makeNode({ stableId: 'property', role: 'DmeProperty', cedsId: 'P1', name: 'P�' }),
	makeNode({ stableId: 'set', role: 'DmeOptionSet', cedsId: 'OS1', name: 'Set' }),
	makeNode({ stableId: 'card', role: 'DmeHubReference', labels: ['HubReference'], name: 'A�b' }),
	makeNode({ stableId: 'text', role: 'DmeEmbedText', name: 'A�b' }),
];
const targetListByEdge = { 'HAS_VALUE set': ['value1', 'value2'], 'HAS_OPTION_SET property': ['set'] };
const baseIndex = {
	nodeByStableId: new Map(nodeList.map((node) => [node.stableId, node])),
	nodeListOfRole: ({ role }) => nodeList.filter((node) => node.role === role),
	targetStableIdListOf: ({ edgeType, fromStableId }) => targetListByEdge[`${edgeType} ${fromStableId}`] || [],
};

const makeRow = ({ code, text, tableName = 'RefOne', lineNumber = 7 }) => ({
	tableName,
	code,
	cellByColumnName: { Description: { value: text, lineNumber, statementKind: 'insert' } },
});

const damagedTextList = findDamagedTexts({ baseIndex });
checkEqual(
	'the damaged texts, in order, without copies',
	damagedTextList.map(({ node, propertyName, valueOrdinal }) => `${node.stableId} ${propertyName} ${valueOrdinal}`),
	['property name 0', 'value1 name 0', 'value2 definition 1', 'value2 name 0'],
);

// --------------------------------------------------
// FIND

const findWith = (rowList) =>
	makeFindRepair({ baseIndex, rowList, propertyCedsIdListByTableName: { RefOne: ['P1'], RefOther: ['P1'], RefTwo: ['P2'] } }).findRepair;
const answer = ({ place, rowList }) => {
	const { reason, repairedText, row } = findWith(rowList)(damagedTextList[place]);
	return reason || `${repairedText} from ${row.tableName} ${row.cellByColumnName.Description.lineNumber}`;
};

checkEqual('not an option value', answer({ place: 0, rowList: [] }), 'notAnOptionValue');
checkEqual('no row', answer({ place: 1, rowList: [makeRow({ code: 'two', text: 'Axb' })] }), 'noIdsReferenceRowByIdJoin');
checkEqual('a table for another property', answer({ place: 1, rowList: [makeRow({ code: 'one', text: 'Axb', tableName: 'RefTwo' })] }), 'noIdsReferenceRowByIdJoin');
checkEqual('a repair', answer({ place: 1, rowList: [makeRow({ code: 'one', text: 'A–b' })] }), 'A–b from RefOne 7');
checkEqual('spaces round the code', answer({ place: 3, rowList: [makeRow({ code: 'two', text: 'Café' })] }), 'Café from RefOne 7');
checkEqual('a difference elsewhere', answer({ place: 1, rowList: [makeRow({ code: 'one', text: 'A–B' })] }), 'idsTextDiffersBeyondTheDamage');
checkEqual('two letters for one', answer({ place: 1, rowList: [makeRow({ code: 'one', text: 'A--b' })] }), 'idsTextDiffersBeyondTheDamage');
checkEqual(
	'two answers',
	answer({ place: 1, rowList: [makeRow({ code: 'one', text: 'A–b' }), makeRow({ code: 'one', text: 'A-b' })] }),
	'moreThanOneIdsText',
);
checkEqual(
	'the same answer three times: the first table, then the first line',
	answer({
		place: 1,
		rowList: [
			makeRow({ code: 'one', text: 'A–b', tableName: 'RefOther', lineNumber: 1 }),
			makeRow({ code: 'one', text: 'A–b', lineNumber: 9 }),
			makeRow({ code: 'one', text: 'A–b', lineNumber: 8 }),
		],
	}),
	'A–b from RefOne 8',
);

// --------------------------------------------------
// BUILD

const graph = makeRepairGraph({
	damagedTextList,
	findRepair: findWith([makeRow({ code: 'one', text: 'A–b' })]),
	layerIdentity: { layerRootStableId: 'layer/', stableIdFor: ({ kind, naturalName }) => `layer/${kind}/${naturalName}` },
	rowsSha256: 'f00',
});
checkEqual('one repair', graph.nodeList.map(({ stableId }) => stableId), ['layer/repair/OV1/name/0']);
const { faithfulText, repairedText, replacementCharacterCount, repairSourceLineNumber } = graph.nodeList[0].propertyByName;
checkEqual('both texts and where the repair is from', [faithfulText, repairedText, replacementCharacterCount, repairSourceLineNumber], ['A�b', 'A–b', 1, 7]);
checkEqual(
	'its edges',
	graph.edgeList.map(({ edgeType, fromStableId, toStableId }) => `${fromStableId} ${edgeType} ${toStableId}`),
	['layer/ DECLARES_REPAIR layer/repair/OV1/name/0', 'layer/repair/OV1/name/0 REPAIRS_TEXT_OF value1'],
);
checkEqual('the counts on the root', [4, 3, 1, 3], [
	graph.rootPropertyByName.damagedTextCount,
	graph.rootPropertyByName.damagedNodeCount,
	graph.rootPropertyByName.repairedTextCount,
	graph.rootPropertyByName.unrepairedTextCount,
]);
checkEqual('the texts left as they are', JSON.parse(graph.rootPropertyByName.unrepairedTextListText)[0], {
	stableId: 'property',
	cedsId: 'P1',
	role: 'DmeProperty',
	propertyName: 'name',
	valueOrdinal: 0,
	reason: 'notAnOptionValue',
});

finish();
