'use strict';

// The walk over a class with two properties, one of which has an option set of one value.

const makeWalk = require('../walkTables');
const { checkEqual, finish } = require('../../../../../test/testKit');
const vocabulary = require('../../../../vocabulary/vocabulary');

const tableProfile = {
	stableIdPrefix: 'p:',
	perStandardLabelByRole: { DmeClass: 'PClass', DmeProperty: 'PProperty', DmeOptionSet: 'PSet', DmeOptionValue: 'PValue', DmeSupport: 'PNamespace' },
	classTable: { definitionTableNumber: 1, termTableNumber: 12 },
	propertyTableList: [{ owningClass: 'Shape', definitionTableNumber: 2, termTableNumber: 13 }],
	optionSetList: [{ owningClass: 'Shape', propertyAlias: 'kind', definitionTableNumber: 3, termTableNumber: 14 }],
	namespaceTable: { tableNumber: 11, noIriCellText: '—', noteNumberListByPrefix: { x: ['1'] } },
};
const makeRow = (lineNumber, cellByColumnName) => ({ lineNumber, cellByColumnName, mistakeIdList: [] });
const makeTable = (tableNumber, rowList) => ({
	tableNumber,
	lineNumber: tableNumber * 10,
	caption: `Caption ${tableNumber}`,
	headingText: `Heading ${tableNumber}`,
	noteTextByNumber: tableNumber === 11 ? { 1: 'About x.' } : {},
	rowList,
});
const define = (alias) => makeRow(1, { alias, description: `A ${alias}.` });
const term = (alias, termNamespace) => makeRow(2, { alias, termIri: termNamespace === '—' ? '—' : `urn:x#${alias}`, termNamespace });

const tableByNumber = {
	1: makeTable(1, [define('Shape')]),
	2: makeTable(2, [define('id'), define('kind')]),
	3: makeTable(3, [define('round')]),
	11: makeTable(11, [makeRow(3, { termNamespace: 'x', namespaceIri: 'urn:x#' })]),
	12: makeTable(12, [term('Shape', 'x')]),
	13: makeTable(13, [term('id', '—'), term('kind', 'x')]),
	14: makeTable(14, [term('round', 'x')]),
};

const walk = ({ changedProfile = {}, changedTables = {} } = {}) => {
	const callList = [];
	const graphKit = {
		rootStableId: 'p:root',
		makeNode: (request) => callList.push(request),
		addEdge: ({ origin, ...request }) => callList.push(request),
		addOptionValue: (request) => callList.push(request),
	};
	const { faultList } = makeWalk({ vocabulary, tableProfile: { ...tableProfile, ...changedProfile } }).walkTables({
		tableByNumber: { ...tableByNumber, ...changedTables },
		graphKit,
	});
	return { callList, faultList };
};

// --------------------------------------------------
// THE WHOLE GRAPH

const { callList, faultList } = walk();
checkEqual('no faults', faultList, []);

checkEqual(
	'the nodes',
	callList.filter(({ role }) => role).map(({ role, perStandardLabel, stableId, name, structural }) => [role, perStandardLabel, stableId, name, structural]),
	[
		['DmeSupport', 'PNamespace', 'p:namespace:x', 'x', { parentId: 'p:root', path: 'namespace.x' }],
		['DmeClass', 'PClass', 'p:Shape', 'Shape', { parentId: 'p:root', path: 'Shape' }],
		['DmeProperty', 'PProperty', 'p:Shape/id', 'id', { parentId: 'p:Shape', path: 'Shape.id', owningName: 'Shape' }],
		['DmeProperty', 'PProperty', 'p:Shape/kind', 'kind', { parentId: 'p:Shape', path: 'Shape.kind', owningName: 'Shape' }],
		['DmeOptionSet', 'PSet', 'p:Shape/kind/vocab', 'Caption 3', { parentId: 'p:Shape/kind', path: 'Shape.kind.vocab', owningName: 'Shape' }],
	],
);

checkEqual(
	'the edges',
	callList.filter(({ edgeType }) => edgeType).map(({ edgeType, fromStableId, toStableId, edgeProperties }) =>
		[fromStableId, edgeType, toStableId, ...(edgeProperties ? [edgeProperties.locator] : [])].join(' '),
	),
	[
		'p:root HAS_SUPPORT p:namespace:x',
		'p:root HAS_CLASS p:Shape',
		'p:Shape REFERENCES p:namespace:x termNamespace',
		'p:Shape HAS_PROPERTY p:Shape/id',
		'p:Shape HAS_PROPERTY p:Shape/kind',
		'p:Shape/kind REFERENCES p:namespace:x termNamespace',
		'p:Shape/kind HAS_OPTION_SET p:Shape/kind/vocab',
		'p:Shape/kind/vocab/round REFERENCES p:namespace:x termNamespace',
	],
);

checkEqual('the value', callList.find(({ optionValueStableId }) => optionValueStableId), {
	name: 'round',
	description: 'A round.',
	carriedProperties: { termIri: 'urn:x#round', termNamespace: 'x', sourceTables: 'Table 3, Table 14' },
	origin: 'line 1',
	optionSetStableId: 'p:Shape/kind/vocab',
	optionValueStableId: 'p:Shape/kind/vocab/round',
	perStandardLabel: 'PValue',
	path: 'Shape.kind.vocab.round',
	owningName: 'Caption 3',
});

const carriedOf = (wantedName) => callList.find(({ name }) => name === wantedName).carriedProperties;
checkEqual('what the namespace carries', carriedOf('x'), {
	namespaceIri: 'urn:x#',
	referencedNotes: 'NOTE 1—About x.',
	sourceTables: 'Table 11',
});
checkEqual('what the option set carries', carriedOf('Caption 3'), { sectionHeading: 'Heading 3', sourceTables: 'Table 3, Table 14' });

// --------------------------------------------------
// FAULTS

checkEqual(
	'every part gives its faults',
	walk({ changedTables: { 12: makeTable(12, []), 13: makeTable(13, []), 14: makeTable(14, []) } }).faultList,
	[
		'Tables 1 and 12, row 1: Shape in one, no row in the other',
		'Tables 2 and 13, row 1: id in one, no row in the other',
		'Tables 3 and 14, row 1: round in one, no row in the other',
	],
);
checkEqual(
	'notes the profile asks for',
	walk({ changedProfile: { namespaceTable: { ...tableProfile.namespaceTable, noteNumberListByPrefix: { x: ['2'], y: ['1'] } } } }).faultList,
	['Table 11 has no NOTE 2', "the profile has notes for y, which isn't in the table"],
);

finish();
