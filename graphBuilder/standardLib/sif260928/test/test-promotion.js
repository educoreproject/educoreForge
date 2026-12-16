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
	makeNode('Sif260928Question', 'q:id', { name: '@RefId', description: 'The ID', relativePath: '@RefId' }),
	makeNode('Sif260928Question', 'q:colour', { name: 'Colour', description: 'Its colour', relativePath: 'Looks/Colour' }),
	makeNode('Sif260928Question', 'q:size', { name: 'Size', relativePath: 'Size' }),
	makeNode('Sif260928Codeset', 'c:colour', { name: 'Looks/Colour' }),
	makeNode('Sif260928CodesetValue', 'v:blue', { name: 'B', valueOrdinal: 2 }),
	makeNode('Sif260928CodesetValue', 'v:red', { name: 'R', valueOrdinal: 1 }),
	{ stableId: 'root', role: 'DmeStandardRoot', labels: ['Sif260928Root'], propertyByName: { version: '1' } },
];
const edgeList = [
	['root', 'HAS_CLASS', '/Boxes/Box'],
	['root', 'HAS_CLASS', '/Lids/Lid'],
	['root', 'HAS_PROPERTY', 'q:id'],
	['root', 'HAS_PROPERTY', 'q:colour'],
	['root', 'HAS_PROPERTY', 'q:size'],
	['root', 'HAS_OPTION_SET', 'c:colour'],
	['/Boxes/Box', 'HAS_FIELD', '/Boxes/Box/@RefId'],
	['/Boxes/Box', 'HAS_FIELD', '/Boxes/Box/Looks/Colour'],
	['/Lids/Lid', 'HAS_FIELD', '/Lids/Lid/Size'],
	['/Boxes/Box', 'HAS_CHILD', '/Boxes/Box/Looks'],
	['/Boxes/Box/Looks', 'HAS_CHILD', '/Boxes/Box/Looks/Colour'],
	['q:id', 'HAS_INSTANCE', '/Boxes/Box/@RefId'],
	['q:colour', 'HAS_INSTANCE', '/Boxes/Box/Looks/Colour'],
	['q:size', 'HAS_INSTANCE', '/Lids/Lid/Size'],
	['/Boxes/Box/Looks/Colour', 'HAS_OPTION_SET', 'c:colour'],
	['c:colour', 'HAS_VALUE', 'v:blue'],
	['c:colour', 'HAS_VALUE', 'v:red'],
].map(([fromStableId, edgeType, toStableId]) => ({ fromStableId, edgeType, toStableId, propertyByName: { provenanceTier: 'structural' } }));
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
	'field|/Boxes/Box/@RefId|/Boxes/Box',
	'asks|/Boxes/Box/@RefId|["@RefId","The ID","@RefId"]',
	'field|/Boxes/Box/Looks/Colour|/Boxes/Box',
	'asks|/Boxes/Box/Looks/Colour|["Colour","Its colour","Looks/Colour"]',
	'allows|/Boxes/Box/Looks/Colour|["R","B"]',
	'field|/Lids/Lid/Size|/Lids/Lid',
	'asks|/Lids/Lid/Size|["Size",null,"Size"]',
	'child|/Boxes/Box/Looks|/Boxes/Box',
	'child|/Boxes/Box/Looks/Colour|/Boxes/Box/Looks',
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

checkEqual('a container that is missing', addedBy({
		nodeList: nodeList.filter((node) => node !== looksContainer),
		edgeList: edgeList.filter(({ fromStableId, toStableId }) => ![fromStableId, toStableId].includes(looksContainer.stableId)),
	}), [
	'unread|a container is missing|/Boxes/Box/Looks',
]);
checkEqual('a container twice', addedBy({ nodeList: [...nodeList, looksContainer] }), [
	'unread|a container too many|/Boxes/Box/Looks',
]);
checkEqual('a property nobody reads', addedBy({ nodeList: changeNode(colourField, { smell: 'none' }) }), [
	'unread|/Boxes/Box/Looks/Colour|smell|"none"',
]);
checkEqual('a node nobody reads', addedBy({ nodeList: [...nodeList, makeNode('Smell', 'smell:1', {})] }), ['unread|smell:1']);
checkEqual('an edge nobody reads', addedBy({ edgeList: [...edgeList, { fromStableId: 'a', edgeType: 'SMELLS_OF', toStableId: 'b' }] }), [
	'unread|a SMELLS_OF b',
]);

// --------------------------------------------------
// EDGES THAT LEAD TO THE WRONG PLACE

// The same edges, but one begins elsewhere. It gives what is new then.
const sourceKeys = new Set(keysOf(sourceStatementList));
const movedFrom = (wantedType, wantedEnd, fromStableId) =>
	keysOf(
		readGraph({
			edgeList: edgeList.map((edge) =>
				edge.edgeType === wantedType && edge.toStableId === wantedEnd ? { ...edge, fromStableId } : edge,
			),
		}).statementList,
	).filter((statementKey) => !sourceKeys.has(statementKey));

checkEqual('a field of another object', movedFrom('HAS_FIELD', '/Lids/Lid/Size', '/Boxes/Box'), ['field|/Lids/Lid/Size|/Boxes/Box']);
checkEqual('an element in another', movedFrom('HAS_CHILD', '/Boxes/Box/Looks', '/Lids/Lid'), ['child|/Boxes/Box/Looks|/Lids/Lid']);
checkEqual('a field that asks something else', movedFrom('HAS_INSTANCE', '/Lids/Lid/Size', 'q:id'), [
	'asks|/Lids/Lid/Size|["@RefId","The ID","@RefId"]',
]);
checkEqual('a value of nothing', movedFrom('HAS_VALUE', 'v:red', 'q:id'), ['allows|/Boxes/Box/Looks/Colour|["B"]']);
checkEqual('a question under an object', movedFrom('HAS_PROPERTY', 'q:id', '/Boxes/Box'), ['unread|not under the root|q:id']);
checkEqual('a field under the root', movedFrom('HAS_CHILD', '/Boxes/Box/Looks/Colour', 'root'), [
	"unread|the root doesn't have|/Boxes/Box/Looks/Colour",
	'child|/Boxes/Box/Looks/Colour|',
]);
const refersToLid = { edgeType: 'REFERENCES_OBJECT', fromStableId: '/Boxes/Box/@RefId', toStableId: '/Lids/Lid' };
checkEqual('a reference that the name contradicts', addedBy({ edgeList: [...edgeList, { ...refersToLid, propertyByName: { resolvedThrough: 'objectName' } }] }), [
	'unread|/Boxes/Box/@RefId refers to Lid',
]);

// --------------------------------------------------
// A DESCRIPTION

const rowTextOf = (statementList) =>
	statementList.find(({ statementKey }) => statementKey === 'row|/Boxes/Box/Looks/Colour').statement.valueText;
checkTrue(
	'a description read otherwise than its cell',
	rowTextOf(readGraph({ nodeList: changeNode(colourField, { description: 'Colour' }) }).statementList) !==
		rowTextOf(sourceStatementList),
);

finish();
