'use strict';

// A specification file of two tables and the graph that it must come out of, both typed by hand.

const { listGraphStatements } = require('../lib/promotion/listGraphStatements');
const { listSourceStatements } = require('../lib/promotion/listSourceStatements');
const { checkEqual, checkTrue, finish } = require('../../../test/testKit');

const fileName = 'boxes.tsv';
const columnLine = 'Name\tMandatory\tCharacteristics\tType\tDescription\tXPath\tCEDS ID\tFormat';
const text = [
	'Box: Table 1',
	columnLine,
	'@RefId\t*\tM\tid\t"The ID "\t/Boxes/Box/@RefId\t\t',
	'Colour\t\tO\ttext\tIts colour\t/Boxes/Box/Looks/Colour\t000123\t"R, B"',
	'',
	'Lid: Table 1',
	columnLine,
	'Size\t\t\tint\t\t/Lids/Lid/Size\t\t',
].join('\r\n');

// --------------------------------------------------
// THE GRAPH

const makeNode = (label, stableId, propertyByName) => ({
	...{ stableId, role: 'DmeInstance', labels: ['ForgedNode', label] },
	propertyByName: { path: stableId, ...propertyByName },
});
const colourField = makeNode('Sif260928Field', '/Boxes/Box/Looks/Colour', {
	...{ name: 'Colour', characteristics: 'O', type: 'text', xpath: '/Boxes/Box/Looks/Colour' },
	...{ descriptionCellText: 'Its colour', description: 'Its colour', descriptionQuoted: false },
	...{ cedsIdCellText: '000123', cedsElementId: '123', format: '"R, B"', sourceLineNumber: 4 },
});
const looksContainer = makeNode('Sif260928Container', '/Boxes/Box/Looks', { name: 'Looks' });
const nodeList = [
	makeNode('Sif260928Object', '/Boxes/Box', { name: 'Box', tableTitleName: 'Box' }),
	makeNode('Sif260928Object', '/Lids/Lid', { name: 'Lid', tableTitleName: 'Lid' }),
	makeNode('Sif260928Field', '/Boxes/Box/@RefId', {
		...{ name: '@RefId', mandatoryCellText: '*', characteristics: 'M', type: 'id', xpath: '/Boxes/Box/@RefId' },
		...{ descriptionCellText: '"The ID "', description: 'The ID', descriptionQuoted: true, sourceLineNumber: 3 },
	}),
	makeNode('Sif260928Field', '/Lids/Lid/Size', {
		...{ name: 'Size', type: 'int', xpath: '/Lids/Lid/Size', descriptionQuoted: false, sourceLineNumber: 8 },
	}),
	colourField,
	looksContainer,
	{ stableId: 'root', role: 'DmeStandardRoot', labels: ['Sif260928Root'], propertyByName: { version: '1' } },
];
const edgeList = [
	{ fromStableId: '/Boxes/Box', edgeType: 'HAS_CHILD', toStableId: '/Boxes/Box/Looks', propertyByName: { provenanceTier: 'structural' } },
];
const readGraph = (changes) => listGraphStatements({ nodeList, edgeList, stableUriPropertyName: 'uri', fileName, ...changes });
const keysOf = (statementList) => statementList.map(({ statementKey }) => statementKey);

// --------------------------------------------------
// WHAT BELONGS TOGETHER

const sourceStatementList = listSourceStatements({ text, fileName });
const omittedList = sourceStatementList.filter(({ statement }) => statement.omittedKind);
checkEqual('the statements of the file', keysOf(sourceStatementList), [
	`file|${fileName}`,
	'table|/Boxes/Box',
	'table|/Lids/Lid',
	'row|/Boxes/Box/@RefId',
	'row|/Boxes/Box/Looks/Colour',
	'row|/Lids/Lid/Size',
	'container|/Boxes/Box/Looks',
]);
checkEqual('only the container is left out', keysOf(omittedList), ['container|/Boxes/Box/Looks']);

const asText = (statementList) => statementList.map((statement) => JSON.stringify(statement)).sort();
const found = readGraph();
checkEqual('the file comes back as it was', found.rebuiltText, text);
checkEqual(
	'and the graph says the same',
	asText(found.statementList),
	asText(sourceStatementList.filter((statement) => !omittedList.includes(statement))),
);

// --------------------------------------------------
// WHAT DOESN'T

const addedBy = (changes) => keysOf(readGraph(changes).statementList).filter((statementKey) => statementKey.startsWith('unread|'));
const changeNode = (changedNode, propertyByName) =>
	nodeList.map((node) =>
		node === changedNode ? { ...node, propertyByName: { ...node.propertyByName, ...propertyByName } } : node,
	);

checkEqual('a container that is missing', addedBy({ nodeList: nodeList.filter((node) => node !== looksContainer) }), [
	'unread|a container is missing|/Boxes/Box/Looks',
]);
checkEqual('a container twice', addedBy({ nodeList: [...nodeList, looksContainer] }), [
	'unread|a container too many|/Boxes/Box/Looks',
]);
checkEqual('a property nobody reads', addedBy({ nodeList: changeNode(colourField, { smell: 'none' }) }), [
	'unread|/Boxes/Box/Looks/Colour|smell|"none"',
]);
checkEqual('a node nobody reads', addedBy({ nodeList: [...nodeList, makeNode('Smell', 'smell:1', {})] }), ['unread|smell:1']);
checkEqual('an edge nobody reads', addedBy({ edgeList: [{ fromStableId: 'a', edgeType: 'SMELLS_OF', toStableId: 'b' }] }), [
	'unread|a SMELLS_OF b',
]);

const rowTextOf = (statementList) =>
	statementList.find(({ statementKey }) => statementKey === 'row|/Boxes/Box/Looks/Colour').statement.valueText;
checkTrue(
	'a description read otherwise than its cell',
	rowTextOf(readGraph({ nodeList: changeNode(colourField, { description: 'Colour' }) }).statementList) !==
		rowTextOf(sourceStatementList),
);

finish();
