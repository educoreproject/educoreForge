'use strict';

const makeReadSource = require('../readSourceStatements');
const makeReadGraph = require('../readGraphStatements');
const collectStatements = require('../../../../../../pluginLib/promotion/collectStatements');
const { makeNode, makeEdge, changeNode, compareSides } = require('../../../../../../pluginLib/promotion/test/compareSides');
const { checkEqual, finish } = require('../../../../../../test/testKit');

const makeText = (...rowList) => `${rowList.map((cellList) => cellList.join('\t')).join('\n')}\n`;
const fileList = [
	{
		tableName: 'concept',
		fileName: 'concept.tsv',
		text: makeText(['conceptOrdinal', 'conceptName', 'conceptDefinition', 'guidePageNumber'], ['1', 'Person', 'Who.', '6'], ['2', 'Event', 'When.', '6']),
	},
	{
		tableName: 'class',
		fileName: 'class.tsv',
		text: makeText(['className', 'classId', 'primaryConcept', 'secondaryConcept', 'guidePageNumber'], ['One', 'C1', 'Person', '—', '24']),
	},
	{
		tableName: 'dateProperty',
		fileName: 'date.tsv',
		text: makeText(['propertyName', 'propertyId', 'classText', 'conceptText', 'guidePageNumber'], ['Day', 'P1', 'One', 'Event, Person', '40']),
	},
];

const makeConcept = (conceptOrdinal, name, definition) =>
	makeNode({ stableId: name, role: 'DmeConcept', name, definition, conceptOrdinal, guidePageNumber: 6, guideRowOrdinal: conceptOrdinal, guideVersion: '14' });
const ofRow = (more) => ({ provenanceTier: 'spec-authoritative', guideRowOrdinal: 1, guideVersion: '14', ...more });
const ofDate = (conceptOrdinal) => ofRow({ guidePropertyName: 'Day', guideClassText: 'One', guidePageNumber: 40, conceptOrdinal });
const graph = {
	nodeList: [makeNode({ stableId: 'layer', role: 'DmeLayerRoot' }), makeConcept(1, 'Person', 'Who.'), makeConcept(2, 'Event', 'When.')],
	edgeList: [
		makeEdge('layer DECLARES_CONCEPT Person'),
		makeEdge('layer DECLARES_CONCEPT Event'),
		makeEdge('base/class HAS_PRIMARY_CONCEPT Person', ofRow({ guideClassName: 'One', guidePageNumber: 24 })),
		makeEdge('base/day HAS_EVENT_DATE_CONCEPT Person', ofDate(2)),
		makeEdge('base/day HAS_EVENT_DATE_CONCEPT Event', ofDate(1)),
		makeEdge('base HAS_LAYER layer'),
	],
	endpointByStableId: new Map([
		['base', makeNode({ stableId: 'base' })],
		['base/class', makeNode({ stableId: 'base/class', cedsId: 'C1' })],
		['base/day', makeNode({ stableId: 'base/day', cedsId: 'P1' })],
	]),
};

const readSource = makeReadSource({ collectStatements });
const readGraph = makeReadGraph({ collectStatements });
const compare = ({ changedFileList = fileList, changedGraph = graph } = {}) =>
	compareSides({ source: readSource({ fileList: changedFileList }), graph: readGraph(changedGraph) });

checkEqual('all is there', compare(), { faultList: [], lostList: [], inventedList: [], leftOutCount: 0 });

const changeEdge = (index, edge) => compare({ changedGraph: { ...graph, edgeList: graph.edgeList.with(index, edge) } });
const ofClass = (more) => ofRow({ guideClassName: 'One', guidePageNumber: 24, ...more });
const differenceTable = [
	['a definition', compare({ changedGraph: changeNode(graph, 'Person', { definition: 'What.' }) }), ['cell|concept|Person|conceptDefinition|Who.'], ['cell|concept|Person|conceptDefinition|What.']],
	['another version', compare({ changedGraph: changeNode(graph, 'Person', { guideVersion: '12' }) }), [], ['unread|Person|guideVersion|"12"']],
	['the second concept for the first', changeEdge(2, makeEdge('base/class HAS_SECONDARY_CONCEPT Person', ofClass())), ['cell|class|C1|primaryConcept|Person', 'cell|class|C1|secondaryConcept|—'], ['cell|class|C1|secondaryConcept|Person']],
	['another tier', changeEdge(2, makeEdge('base/class HAS_PRIMARY_CONCEPT Person', ofClass({ provenanceTier: 'structural' }))), [], ['unread|HAS_PRIMARY_CONCEPT base/class Person|provenanceTier|"structural"']],
	['two edges of a row differ', changeEdge(3, makeEdge('base/day HAS_EVENT_DATE_CONCEPT Person', { ...ofDate(2), guidePageNumber: 41 })), [], ['cell|dateProperty|P1|guidePageNumber|41']],
	['a gap in the order', changeEdge(3, makeEdge('base/day HAS_EVENT_DATE_CONCEPT Person', ofDate(3))), [], ['unread|HAS_EVENT_DATE_CONCEPT base/day Person|conceptOrdinal|3']],
	['an edge nobody reads', compare({ changedGraph: { ...graph, edgeList: [...graph.edgeList, makeEdge('base/day USES Person')] } }), [], ['unread|USES|base/day|Person']],
];
differenceTable.forEach(([what, { faultList, lostList, inventedList }, lost, invented]) =>
	checkEqual(what, [faultList, lostList, inventedList], [[], lost, invented])
);

const shortFile = { ...fileList[1], text: makeText(['className', 'classId'], ['One', 'C1', 'more']) };
checkEqual('a cell too many', readSource({ fileList: [shortFile] }).faultList, ['class.tsv line 2: 3 cells for 2 columns']);

finish();
