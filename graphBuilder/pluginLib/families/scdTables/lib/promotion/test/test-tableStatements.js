'use strict';

const makeReadSource = require('../readSourceTables');
const makeReadGraph = require('../readGraphTables');
const collectStatements = require('../../../../../promotion/collectStatements');
const sortGraph = require('../../../../../promotion/sortGraph');
const { makeNode, makeEdge, changeNode, compareSides } = require('../../../../../promotion/test/compareSides');
const { checkEqual, finish } = require('../../../../../../test/testKit');

// --------------------------------------------------
// A CLASS, ITS PROPERTY, A SET OF ONE VALUE AND A NAMESPACE

const tableProfile = {
	stableIdPrefix: 'p:',
	perStandardLabelByRole: { DmeClass: 'PClass', DmeProperty: 'PProperty', DmeOptionSet: 'PSet', DmeOptionValue: 'PValue', DmeSupport: 'PNamespace' },
	classTable: { definitionTableNumber: 1, termTableNumber: 5 },
	propertyTableList: [{ owningClass: 'Shape', definitionTableNumber: 2, termTableNumber: null }],
	optionSetList: [{ owningClass: 'Shape', propertyAlias: 'kind', definitionTableNumber: 3, termTableNumber: null }],
	namespaceTable: { tableNumber: 4, noIriCellText: '—', noteNumberListByPrefix: { x: ['1'] } },
	notCarriedTableList: [{ tableNumber: 6 }],
	columnNameByHeader: { Ref: 'clauseRef', Name: 'alias', Definition: 'description', IRI: 'termIri', Namespace: 'termNamespace', Address: 'namespaceIri' },
	knownMistakeList: [
		{ mistakeId: 'M1', tableNumber: 2, rowFirstCell: '1.1', missingHeaderList: ['Definition'] },
		{ mistakeId: 'M2', tableNumber: 5, rowFirstCell: 'Shape' },
	],
};

const makeTable = (tableNumber, caption, headerList, ...lineList) => [
	`<p align="center"><strong>Table ${tableNumber}—${caption}</strong></p>`,
	`<tr>${headerList.map((header) => `<th>${header}</th>`).join('')}</tr>`,
	...lineList,
];
const makeRow = (...cellList) => `<tr>${cellList.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
const sourceText = [
	'## 1. Model',
	...makeTable(1, 'Classes', ['Ref', 'Name', 'Definition'], makeRow('1', 'Shape', 'See NOTE 2.'), '<tr><td colspan="3">NOTE 1—Unused. NOTE 2—Used.</td></tr>'),
	...makeTable(2, 'Shape', ['Ref', 'Name', 'Definition'], makeRow('1.1', 'kind')),
	...makeTable(3, 'Kinds', ['Name', 'Definition'], makeRow('round', 'Like <code>O</code>.')),
	...makeTable(4, 'Namespaces', ['Namespace', 'Address'], makeRow('x', 'urn:x#')),
	'> **NOTE 1**—About x.',
	...makeTable(5, 'Terms', ['Name', 'IRI', 'Namespace'], makeRow('Shape', 'urn:x#Shape', 'x')),
	...makeTable(6, 'Others', ['Namespace'], makeRow('y')),
].join('\n');

const common = { crossRefs: '[]', path: 'x', depth: 1 };
const graph = {
	nodeList: [
		makeNode({ stableId: 'root', role: 'DmeStandardRoot', name: 'P' }),
		makeNode({
			...common,
			stableId: 'p:Shape',
			role: 'DmeClass',
			labels: ['DmeClass', 'PClass'],
			parentId: 'root',
			name: 'Shape',
			clauseRef: '1',
			description: 'See NOTE 2.',
			termIri: 'urn:x#Shape',
			termNamespace: 'x',
			referencedNotes: 'NOTE 2—Used.',
			sourceTables: 'Table 1, Table 5',
			sourceErratum: 'M2',
		}),
		makeNode({
			...common,
			stableId: 'p:Shape/kind',
			role: 'DmeProperty',
			labels: ['PProperty'],
			parentId: 'p:Shape',
			name: 'kind',
			clauseRef: '1.1',
			sourceTables: 'Table 2',
			sourceErratum: 'M1',
		}),
		makeNode({
			...common,
			stableId: 'SET',
			role: 'DmeOptionSet',
			labels: ['PSet'],
			parentId: 'p:Shape/kind',
			name: 'Kinds',
			sectionHeading: '1. Model',
			sourceTables: 'Table 3',
		}),
		makeNode({
			...common,
			stableId: 'VALUE',
			role: 'DmeOptionValue',
			labels: ['PValue'],
			parentId: 'SET',
			name: 'round',
			description: 'Like O.',
			sourceTables: 'Table 3',
		}),
		makeNode({
			...common,
			stableId: 'NAMESPACE',
			role: 'DmeSupport',
			labels: ['PNamespace'],
			parentId: 'root',
			name: 'x',
			namespaceIri: 'urn:x#',
			referencedNotes: 'NOTE 1—About x.',
			sourceTables: 'Table 4',
		}),
	],
	edgeList: [
		makeEdge('root HAS_CLASS p:Shape'),
		makeEdge('p:Shape HAS_PROPERTY p:Shape/kind'),
		makeEdge('p:Shape/kind HAS_OPTION_SET SET'),
		makeEdge('SET HAS_VALUE VALUE'),
		makeEdge('root HAS_SUPPORT NAMESPACE'),
		makeEdge('p:Shape REFERENCES NAMESPACE', { locator: 'termNamespace' }),
	],
};

// the IDs of the set, its value and the namespace as the program makes them
const stableIds = require('../../stableIds')(tableProfile);
const place = { className: 'Shape', propertyName: 'kind' };
const realIdByName = {
	SET: stableIds.forOptionSet(place),
	VALUE: stableIds.forOptionValue({ ...place, valueName: 'round' }),
	NAMESPACE: stableIds.forNamespace({ namespacePrefix: 'x' }),
};
const useRealIds = (value) => JSON.parse(JSON.stringify(value).replace(/"(SET|VALUE|NAMESPACE)"/g, (all, name) => `"${realIdByName[name]}"`));

const readSource = makeReadSource({ collectStatements, tableProfile, rootStableId: 'root' });
const readGraph = makeReadGraph({ collectStatements, sortGraph, tableProfile, stableUriPropertyName: 'pUri' });
const compare = ({ text = sourceText, changedGraph = graph } = {}) =>
	compareSides({ source: readSource({ sourceText: text }), graph: readGraph(useRealIds(changedGraph)) });

// --------------------------------------------------
// ALIKE

// left out: five captions, the cell of Table 6 and the unused note
checkEqual('all is there', compare(), { faultList: [], lostList: [], inventedList: [], leftOutCount: 7 });

// --------------------------------------------------
// WHAT DIFFERS

const changeText = (oldText, newText) => compare({ text: sourceText.replace(oldText, newText) });
const changeGraph = (stableId, changedByName) => compare({ changedGraph: changeNode(graph, stableId, changedByName) });

const differenceTable = [
	['a cell of the source', changeText('urn:x#<', 'urn:y#<'), ['cell|4|x|namespaceIri|urn:y#'], ['cell|4|x|namespaceIri|urn:x#']],
	['a needed note', changeText('Used.<', 'Useful.<'), ['note|1|1|2|Useful.'], ['note|1|1|2|Used.']],
	['a caption', changeText('Kinds', 'Sorts'), ['caption|3|Sorts'], ['caption|3|Kinds']],
	['a heading', changeText('1. Model', '1. Form'), ['heading|3|1. Form'], ['heading|3|1. Model']],
	['a mistake is not marked', changeGraph('p:Shape', { sourceErratum: undefined }), ['mistake|1|1|M2'], []],
	['a text of the graph', changeGraph('VALUE', { description: 'Flat.' }), ['cell|3|round|description|Like O.'], ['cell|3|round|description|Flat.']],
	['another parent', changeGraph('p:Shape/kind', { parentId: 'root' }), ['held|p:Shape/kind|DmeProperty|PProperty|p:Shape|p:Shape'], ['held|p:Shape/kind|DmeProperty|PProperty|root|p:Shape']],
	['a property nobody reads', changeGraph('p:Shape', { size: 1 }), [], ['unread|p:Shape|size|1']],
	['another URI', changeGraph('p:Shape', { pUri: 'p:Form' }), [], ['unread|p:Shape|pUri|"p:Form"']],
	['a cross-reference', changeGraph('p:Shape', { crossRefs: '[1]' }), [], ['unread|p:Shape|crossRefs|"[1]"']],
	['a link is gone', compare({ changedGraph: { ...graph, edgeList: graph.edgeList.slice(0, -1) } }), [`namespace|p:Shape|${realIdByName.NAMESPACE}`], []],
	['a link nobody reads', compare({ changedGraph: { ...graph, edgeList: [...graph.edgeList, makeEdge('p:Shape REFERENCES VALUE')] } }), [], [`unread|REFERENCES|p:Shape|${realIdByName.VALUE}`]],
];
differenceTable.forEach(([what, { faultList, lostList, inventedList }, lost, invented]) =>
	checkEqual(what, [faultList, lostList, inventedList], [[], lost, invented])
);

checkEqual('a cell too many', changeText('<td>kind</td>', '<td>kind</td><td>more</td>').faultList, ['line 8: Table 2 has 3 cells for 2 columns']);
checkEqual('a table is gone', changeText('Table 5—', 'Table 7—').faultList, ['the source has no Table 5']);
checkEqual('no root', compare({ changedGraph: { ...graph, nodeList: graph.nodeList.slice(1), edgeList: [] } }).faultList, ['the graph has 0 roots, not one']);

finish();
