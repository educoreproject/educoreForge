'use strict';

const makeReadSource = require('../readSourceStatements');
const makeReadGraph = require('../readGraphStatements');
const collectStatements = require('../../../../pluginLib/promotion/collectStatements');
const sortGraph = require('../../../../pluginLib/promotion/sortGraph');
const { makeNode, makeEdge, changeNode, compareSides } = require('../../../../pluginLib/promotion/test/compareSides');
const { checkEqual, finish } = require('../../../../test/testKit');

// --------------------------------------------------
// TWO SHAPES, AND A PROPERTY THAT TWO FILES DESCRIBE

const sourceProfile = {
	shapeColumnList: [
		{ columnName: 'shapeID', carriage: 'identity' },
		{ columnName: 'label', carriage: 'name' },
		{ columnName: 'target', carriage: 'termCurie' },
	],
	profileColumnList: [
		{ columnName: '0', carriage: 'notCarried' },
		{ columnName: 'shapeID', carriage: 'ownerIdentity' },
		{ columnName: 'propertyID', carriage: 'identityAndTermCurie' },
		{ columnName: 'propertyLabel', carriage: 'name' },
		{ columnName: 'mandatory', carriage: 'boolean', propertyName: 'mandatory' },
		{ columnName: 'valueConstraint', carriage: 'byConstraintType' },
		{ columnName: 'valueConstraintType', carriage: 'text', propertyName: 'valueConstraintType' },
		{ columnName: 'valueShape', carriage: 'shapeReference' },
		{ columnName: 'valueClass', carriage: 'crossRefLines' },
		{ columnName: 'note', carriage: 'text', propertyName: 'usageNote', dmeTextPropertyName: 'description' },
	],
	booleanByCellText: { TRUE: true, FALSE: false },
	curiePattern: '^([a-z]+):([A-Za-z0-9]+)$',
	listConstraintType: 'picklist',
	knownConflictList: [{ shapeID: 'A', propertyID: 'x:kind', columnName: 'mandatory', resolvedCellText: 'TRUE' }],
};

const makeFile = (sourceFileName, ...cellByHeaderList) => ({
	rowList: cellByHeaderList.map((cellByHeader, index) => ({
		sourceFileName,
		lineNumber: index + 2,
		cellByHeader,
		cellList: Object.values(cellByHeader),
	})),
});
const row = {
	0: '7',
	shapeID: 'A',
	propertyID: 'x:kind',
	propertyLabel: 'Kind',
	mandatory: 'TRUE',
	valueConstraint: 'x:one\ntwo\ntwo',
	valueConstraintType: 'picklist',
	valueShape: 'B',
	valueClass: 'x:K ',
	note: 'Use it.',
};
const readSource = (changed = {}) =>
	makeReadSource({ collectStatements, sourceProfile, rootStableId: 'root' })({
		shapeFile: makeFile('shapes.csv', { shapeID: 'A', label: 'First', target: 'x:A' }, { shapeID: 'B', label: 'Second', target: '' }),
		namespaceFile: makeFile('namespaces.csv', { prefix: 'x', URI: 'urn:x#' }),
		metadataFile: { headerList: ['title', 'T'], ...makeFile('about.csv', { title: 'date', T: '2026' }) },
		profileFileList: [makeFile('a.csv', { ...row, ...changed }), makeFile('b.csv', { ...row, 0: '', valueClass: 'x:K', mandatory: 'FALSE' })],
	});

const kind = 'pescld:shape/A/x:kind';
const list = 'pescld:picklist/A/x:kind';
const makeShape = (shapeID, more) =>
	makeNode({ stableId: `pescld:shape/${shapeID}`, role: 'DmeClass', labels: ['PescLdShape'], parentId: 'root', crossRefs: '[]', ...more });
const makeValue = (name, more) =>
	makeNode({ stableId: `${list}/${name}`, role: 'DmeOptionValue', labels: ['PescLdPicklistValue'], parentId: list, name, crossRefs: '[]', ...more });
const graph = {
	nodeList: [
		makeNode({ stableId: 'root', role: 'DmeStandardRoot' }),
		makeShape('A', { name: 'First', termCurie: 'x:A', termIri: 'urn:x#A' }),
		makeShape('B', { name: 'Second' }),
		makeNode({
			stableId: kind,
			role: 'DmeProperty',
			labels: ['PescLdProperty'],
			parentId: 'pescld:shape/A',
			name: 'Kind',
			termCurie: 'x:kind',
			termIri: 'urn:x#kind',
			mandatory: true,
			valueConstraintType: 'picklist',
			usageNote: 'Use it.',
			description: 'Use it.',
			sourceTabs: '["a.csv","b.csv"]',
			sourceValueConflicts: JSON.stringify([
				{ columnName: 'mandatory', cellTextBySourceFileName: { 'a.csv': 'TRUE', 'b.csv': 'FALSE' }, resolvedCellText: 'TRUE' },
			]),
			crossRefs: '[{"raw":"x:K","locator":"valueClass"}]',
		}),
		makeNode({ stableId: list, role: 'DmeOptionSet', labels: ['PescLdPicklist'], parentId: kind, name: 'Kind' }),
		makeValue('x:one', { termCurie: 'x:one', termIri: 'urn:x#one' }),
		makeValue('two', { listRepeatCount: 2 }),
	],
	edgeList: [
		makeEdge('root HAS_CLASS pescld:shape/A'),
		makeEdge('root HAS_CLASS pescld:shape/B'),
		makeEdge(`pescld:shape/A HAS_PROPERTY ${kind}`),
		makeEdge(`${kind} HAS_OPTION_SET ${list}`),
		makeEdge(`${list} HAS_VALUE ${list}/x:one`),
		makeEdge(`${list} HAS_VALUE ${list}/two`),
		makeEdge(`${kind} REFERENCES pescld:shape/B`, { locator: 'valueShape' }),
	],
};
const readGraph = makeReadGraph({ collectStatements, sortGraph, sourceProfile, stableUriPropertyName: 'pescldStableId' });
const compare = ({ changedRow, changedGraph = graph } = {}) => compareSides({ source: readSource(changedRow), graph: readGraph(changedGraph) });

// --------------------------------------------------
// ALIKE, AND WHAT DIFFERS

// left out: a row's number, a space, the namespace and two rows about the package
checkEqual('all is there', compare(), { faultList: [], lostList: [], inventedList: [], leftOutCount: 5 });

const changeGraph = (stableId, changedByName) => compare({ changedGraph: changeNode(graph, stableId, changedByName) });
const ofKind = (text) => `property|${kind}|${text}`;
const differenceTable = [
	['a text of one file', compare({ changedRow: { note: 'Use it now.' } }), [ofKind('description|Use it now.'), ofKind('note|Use it now.')], []],
	['a column nobody knows', compare({ changedRow: { colour: 'red' } }), [ofKind('colour|red')], []],
	['a name', changeGraph('pescld:shape/A', { name: 'Last' }), ['shape|pescld:shape/A|label|First'], ['shape|pescld:shape/A|label|Last']],
	['the value that the files differ in', changeGraph(kind, { mandatory: false }), [], [`unread|${kind}|mandatory|false`]],
	['a file is not named', changeGraph(kind, { sourceTabs: '["a.csv"]' }), [ofKind('inFile|b.csv')], []],
	['how often a value is there', changeGraph(`${list}/two`, { listRepeatCount: 3 }), [`valueRepeated|${list}/two|2`], [`valueRepeated|${list}/two|3`]],
	['the IRI of a value', changeGraph(`${list}/x:one`, { termIri: 'urn:y' }), [`valueTerm|${list}/x:one|x:one|urn:x#one`], [`valueTerm|${list}/x:one|x:one|urn:y`]],
	['a constraint said to be without text', changeGraph(kind, { valueConstraintDeclaredEmpty: true }), [], [ofKind('valueConstraint|(nothing)')]],
	['a property nobody reads', changeGraph(list, { size: 1 }), [], [`unread|${list}|size|1`]],
	['a link is gone', compare({ changedGraph: { ...graph, edgeList: graph.edgeList.slice(0, -1) } }), [ofKind('valueShape|pescld:shape/B')], []],
	['a link nobody reads', compare({ changedGraph: { ...graph, edgeList: [...graph.edgeList, makeEdge(`${kind} REFERENCES root`)] } }), [], [`unread|REFERENCES|${kind}|root`]],
];
differenceTable.forEach(([what, { faultList, lostList, inventedList }, lost, invented]) =>
	checkEqual(what, [faultList, lostList, inventedList], [[], lost, invented])
);

const limited = { valueConstraintType: 'maxLength', valueConstraint: '' };
checkEqual(
	'a constraint without its text',
	[...readSource(limited).statementByKey.keys()].filter((statementKey) => statementKey.includes('|valueConstraint|')),
	[ofKind('valueConstraint|(nothing)')]
);

finish();
