'use strict';

const makeReadSource = require('../readSourceStatements');
const makeReadGraph = require('../readGraphStatements');
const collectStatements = require('../../../../pluginLib/promotion/collectStatements');
const sortGraph = require('../../../../pluginLib/promotion/sortGraph');
const writeTerm = require('../../../../pluginLib/promotion/writeTerm');
const { makeNode, makeEdge, changeNode, compareSides } = require('../../../../pluginLib/promotion/test/compareSides');
const { checkEqual, finish } = require('../../../../test/testKit');

const typeIri = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const termProfile = {
	namespaceIri: 'v:',
	nodeKindByTypeIri: { 'o:Class': { role: 'DmeClass', perStandardLabel: 'VClass' } },
	valueKindByName: { english: { termKind: 'literal', languageTag: 'en' } },
	readingByPredicateIri: {
		'o:comment': { carriedName: 'description', valueKind: 'english' },
		'o:parent': { edgeType: 'SUBCLASS_OF' },
		'o:uses': { edgeType: 'REFERENCES', hasLocator: true },
		'o:see': {},
	},
	knownMistakeList: [{ mistakeId: 'E1', subjectIri: 'v:Unit', predicateIri: 'o:uses', objectIri: 'v:Gone' }],
};

const sourceText = [
	'<v:> <o:title> "V"@en .',
	`<v:Size> <${typeIri}> <o:Class> .`,
	'<v:Size> <o:comment> "How \\"big\\"."@en .',
	'<v:Size> <o:see> <w:Size> .',
	`<v:Unit> <${typeIri}> <o:Class> .`,
	'<v:Unit> <o:parent> <v:Size> .',
	'<v:Unit> <o:uses> <v:Size> .',
	'<v:Unit> <o:uses> <v:Gone> .',
	'',
].join('\n');

const makeClass = (name, more) =>
	makeNode({ stableId: `v:${name}`, role: 'DmeClass', labels: ['VClass'], name, path: name, parentId: 'v:', termIri: `v:${name}`, rdfTypeList: '["o:Class"]', ...more });
const graph = {
	nodeList: [
		makeNode({ stableId: 'v:', role: 'DmeStandardRoot' }),
		makeClass('Size', { description: 'How "big".', crossRefs: '[{"raw":"w:Size","locator":"o:see"}]' }),
		makeClass('Unit', { sourceErratum: 'E1', crossRefs: '[]' }),
	],
	edgeList: [
		makeEdge('v: HAS_CLASS v:Size'),
		makeEdge('v: HAS_CLASS v:Unit'),
		makeEdge('v:Unit SUBCLASS_OF v:Size'),
		makeEdge('v:Unit REFERENCES v:Size', { locator: 'o:uses' }),
	],
};

const readSource = makeReadSource({ collectStatements, termProfile });
const readGraph = makeReadGraph({ collectStatements, sortGraph, writeTerm, termProfile, stableUriPropertyName: 'termIri' });
const compare = ({ text = sourceText, changedGraph = graph } = {}) =>
	compareSides({ source: readSource({ sourceText: text }), graph: readGraph(changedGraph) });

checkEqual('all is there', compare(), { faultList: [], lostList: [], inventedList: [], leftOutCount: 2 });

const changeGraph = (changedByName) => compare({ changedGraph: changeNode(graph, 'v:Unit', changedByName) });
const changeEdge = (index, edge) => compare({ changedGraph: { ...graph, edgeList: graph.edgeList.with(index, edge) } });
const differenceTable = [
	['a text', compare({ text: sourceText.replace('How', 'So') }), ['triple|<v:Size> <o:comment> "So \\"big\\"."@en'], ['triple|<v:Size> <o:comment> "How \\"big\\"."@en']],
	['a name', changeGraph({ name: 'Unity' }), ['name|v:Unit|Unit|Unit'], ['name|v:Unit|Unity|Unit']],
	['a type', changeGraph({ rdfTypeList: '[]' }), [`triple|<v:Unit> <${typeIri}> <o:Class>`], []],
	['a mistake is not marked', changeGraph({ sourceErratum: undefined }), [], ['unread|v:Unit|sourceErratum|']],
	['a property nobody reads', changeGraph({ size: 1 }), [], ['unread|v:Unit|size|1']],
	['another owner', changeEdge(1, makeEdge('v:Size HAS_CLASS v:Unit')), ['node|v:Unit|DmeClass|VClass|v:|v:'], ['node|v:Unit|DmeClass|VClass|v:|v:Size']],
	['a turned edge', changeEdge(2, makeEdge('v:Size SUBCLASS_OF v:Unit')), ['triple|<v:Unit> <o:parent> <v:Size>'], ['triple|<v:Size> <o:parent> <v:Unit>']],
	['a locator nobody knows', changeEdge(3, makeEdge('v:Unit REFERENCES v:Size', { locator: 'o:new' })), ['triple|<v:Unit> <o:uses> <v:Size>'], ['unread|REFERENCES|v:Unit|v:Size']],
];
differenceTable.forEach(([what, { faultList, lostList, inventedList }, lost, invented]) =>
	checkEqual(what, [faultList, lostList, inventedList], [[], lost, invented])
);

const faultsOf = (text) => readSource({ sourceText: text }).faultList;
checkEqual('no statement', faultsOf('<v:Size> .'), ["line 1 isn't a statement: <v:Size> ."]);
checkEqual('a term without a type', faultsOf('<v:Size> <o:see> <w:Size> .'), ['v:Size: 0 of its types decide the kind of node, not one']);
checkEqual('an edge to nothing', changeEdge(2, makeEdge('v:Unit SUBCLASS_OF v:Gone')).faultList, ['the edge SUBCLASS_OF v:Unit v:Gone leads nowhere']);

finish();
