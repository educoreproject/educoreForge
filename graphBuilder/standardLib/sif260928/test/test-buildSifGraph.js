'use strict';

// Three fields typed by hand, and a graphKit that only writes down what it is asked.

const { buildSifGraph } = require('../lib/graph/buildSifGraph');
const readablePath = require('../../../pluginLib/names/readablePath');
const vocabulary = require('../../../pluginLib/vocabulary/vocabulary');
const { checkEqual, finish } = require('../../../test/testKit');

const makeField = (xpath, others) => ({ xpath, name: xpath.split('/').at(-1), tableTitle: 'Boxes', sourceLineNumber: 3, ...others });

const nodeList = [];
const edgeTextList = [];
const graphKit = {
	rootStableId: 'root',
	makeNode: (node) => nodeList.push(node),
	addOptionValue: ({ optionValueStableId, ...value }) => nodeList.push({ stableId: optionValueStableId, ...value }),
	addEdge: ({ fromStableId, edgeType, toStableId }) => edgeTextList.push(`${fromStableId} ${edgeType} ${toStableId}`),
};

// The long digests are replaced by a short word, so that the expected edges can be read.
const shorten = (text) => text.replace(/[0-9a-f]{64}/g, '#').replace(/sif260928:/g, '');

const result = buildSifGraph({
	parsed: {
		fieldList: [
			makeField('/Boxes/Box/Weight', { description: 'How heavy.' }),
			makeField('/Boxes/Box/Weight/@Unit', { format: '"g, kg"', codeValueList: ['g', 'kg'] }),
			makeField('/Boxes/Box/Lid/BoxRefId'),
		],
		tableTitleByRefIdName: {},
	},
	graphKit,
	vocabulary,
	readablePath,
});

checkEqual('no faults', result, { faultList: [], unresolvedXpathList: [] });
checkEqual('every edge', edgeTextList.map(shorten).sort(), [
	'container/Boxes/Box/Lid HAS_CHILD field/Boxes/Box/Lid/BoxRefId',
	'field/Boxes/Box/Lid/BoxRefId REFERENCES_OBJECT object/Boxes/Box',
	'field/Boxes/Box/Weight HAS_CHILD field/Boxes/Box/Weight/@Unit',
	'field/Boxes/Box/Weight/@Unit HAS_OPTION_SET codeset/#',
	'object/Boxes/Box HAS_CHILD container/Boxes/Box/Lid',
	'object/Boxes/Box HAS_FIELD field/Boxes/Box/Lid/BoxRefId',
	'object/Boxes/Box HAS_FIELD field/Boxes/Box/Weight',
	'object/Boxes/Box HAS_FIELD field/Boxes/Box/Weight/@Unit',
	'question/# HAS_INSTANCE field/Boxes/Box/Lid/BoxRefId',
	'question/# HAS_INSTANCE field/Boxes/Box/Weight',
	'question/# HAS_INSTANCE field/Boxes/Box/Weight/@Unit',
	'root HAS_CLASS object/Boxes/Box',
	'root HAS_OPTION_SET codeset/#',
	'root HAS_PROPERTY question/#',
	'root HAS_PROPERTY question/#',
	'root HAS_PROPERTY question/#',
]);

const weight = nodeList.find(({ stableId }) => stableId === 'sif260928:field/Boxes/Box/Weight');
checkEqual('a field is in its object', weight.structural, { parentId: 'sif260928:object/Boxes/Box', path: '/Boxes/Box/Weight' });
checkEqual(
	'a field names its question',
	nodeList.some(({ stableId }) => stableId === `sif260928:question/${weight.carriedProperties.questionRefId}`),
	true,
);
checkEqual(
	'values are counted from 1',
	nodeList.filter(({ perStandardLabel }) => perStandardLabel === 'Sif260928CodesetValue').map(({ name, carriedProperties }) => [name, carriedProperties]),
	[['g', { valueOrdinal: 1 }], ['kg', { valueOrdinal: 2 }]],
);

finish();
