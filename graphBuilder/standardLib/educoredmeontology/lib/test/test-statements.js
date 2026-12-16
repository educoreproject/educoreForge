'use strict';

const makeReadSource = require('../readSourceStatements');
const makeReadGraph = require('../readGraphStatements');
const rdfIris = require('../rdfIris.json');
const collectStatements = require('../../../../pluginLib/promotion/collectStatements');
const sortGraph = require('../../../../pluginLib/promotion/sortGraph');
const writeTerm = require('../../../../pluginLib/promotion/writeTerm');
const { makeNode, makeEdge, changeNode, compareSides } = require('../../../../pluginLib/promotion/test/compareSides');
const { checkEqual, finish } = require('../../../../test/testKit');

// --------------------------------------------------
// A FILE WITH A HEADER, A CLASS WITH A LIST, A SCHEME WITH A CONCEPT, AND ANOTHER VOCABULARY'S TERM

const support = (perStandardLabel) => ({ role: 'DmeSupport', perStandardLabel });
const sourceProfile = {
	ownNamespaceIri: 'http://own/',
	borrowedIdPrefix: 'b/',
	headerTypeIri: 'o:Header',
	borrowedNodeKind: support('Borrowed'),
	nodeKindByTypeIri: {
		'o:Header': support('Header'),
		'o:Class': { role: 'DmeClass', perStandardLabel: 'Class' },
		'o:Scheme': { role: 'DmeOptionSet', perStandardLabel: 'Scheme' },
		'o:Concept': { role: 'DmeOptionValue', perStandardLabel: 'Concept' },
	},
	nodeKindByPredicateIri: {},
	readingByPredicateIri: {
		'o:note': { text: { carriedName: 'noteList', languageTag: 'en', isMany: true } },
		'o:union': { list: { carriedName: 'unionJson' } },
		'o:parent': { link: { edgeType: 'SUBCLASS_OF' } },
	},
};

const iriTerm = (iri) => ({ termKind: 'iri', iri });
const blankTerm = (blankNodeLabel) => ({ termKind: 'blankNode', blankNodeLabel });
const textTerm = (lexicalForm) => ({ termKind: 'literal', lexicalForm, languageTag: 'en' });
const state = (subjectTerm, predicateIri, objectTerm) => ({ subjectTerm, predicateIri, objectTerm, lineNumber: 4 });
const typed = (iri, typeIri) => state(iriTerm(iri), rdfIris.type, iriTerm(typeIri));
const statementList = [
	typed('http://own/doc', 'o:Header'),
	typed('http://own/Shape', 'o:Class'),
	state(iriTerm('http://own/Shape'), 'o:note', textTerm('One.')),
	state(iriTerm('http://own/Shape'), 'o:note', textTerm('Two.')),
	state(iriTerm('http://own/Shape'), 'o:parent', iriTerm('http://other/Thing')),
	state(iriTerm('http://own/Shape'), 'o:union', blankTerm('1')),
	state(blankTerm('1'), rdfIris.first, iriTerm('http://own/A')),
	state(blankTerm('1'), rdfIris.rest, blankTerm('2')),
	state(blankTerm('2'), rdfIris.first, iriTerm('http://own/B')),
	state(blankTerm('2'), rdfIris.rest, iriTerm(rdfIris.nil)),
	typed('http://own/Kinds', 'o:Scheme'),
	typed('http://own/round', 'o:Concept'),
	state(iriTerm('http://own/round'), rdfIris.inScheme, iriTerm('http://own/Kinds')),
	typed('http://other/Thing', 'o:Class'),
];

const iriByPrefix = { own: 'http://own/', other: 'http://other/' };
const { namedByIri } = require('../nameSubjects')({
	subjectIriList: ['http://own/doc', 'http://own/Shape', 'http://own/Kinds', 'http://own/round', 'http://other/Thing'],
	iriByPrefix,
	sourceProfile,
});
const idOf = (iri) => namedByIri[iri].stableId;
const [doc, shape, kinds, round, thing] = Object.keys(namedByIri).map(idOf);

const makeTerm = ({ termIri, role, label, parentId, typeIri, ...more }) =>
	makeNode({
		stableId: idOf(termIri),
		role,
		labels: [label],
		name: namedByIri[termIri].name,
		path: idOf(termIri),
		parentId,
		termIri,
		sourceFileName: 'a.ttl',
		rdfTypeList: JSON.stringify([typeIri]),
		crossRefs: '[]',
		...more,
	});
const graph = {
	nodeList: [
		makeNode({ stableId: 'root', role: 'DmeStandardRoot' }),
		makeTerm({ termIri: 'http://own/doc', role: 'DmeSupport', label: 'Header', parentId: 'root', typeIri: 'o:Header' }),
		makeTerm({
			termIri: 'http://own/Shape',
			role: 'DmeClass',
			label: 'Class',
			parentId: 'root',
			typeIri: 'o:Class',
			noteList: '["One.","Two."]',
			unionJson: '["http://own/A","http://own/B"]',
		}),
		makeTerm({ termIri: 'http://own/Kinds', role: 'DmeOptionSet', label: 'Scheme', parentId: 'root', typeIri: 'o:Scheme' }),
		makeTerm({ termIri: 'http://own/round', role: 'DmeOptionValue', label: 'Concept', parentId: kinds, typeIri: 'o:Concept' }),
		makeTerm({
			termIri: 'http://other/Thing',
			role: 'DmeSupport',
			label: 'Borrowed',
			parentId: doc,
			typeIri: 'o:Class',
			termCurie: 'other:Thing',
		}),
	],
	edgeList: [
		makeEdge(`root HAS_SUPPORT ${doc}`),
		makeEdge(`root HAS_CLASS ${shape}`),
		makeEdge(`root HAS_OPTION_SET ${kinds}`),
		makeEdge(`${kinds} HAS_VALUE ${round}`),
		makeEdge(`${doc} HAS_SUPPORT ${thing}`),
		makeEdge(`${shape} SUBCLASS_OF ${thing}`),
	],
};

const readSource = makeReadSource({ collectStatements, writeTerm, sourceProfile, rootStableId: 'root' });
const readGraph = makeReadGraph({ collectStatements, sortGraph, writeTerm, sourceProfile, stableUriPropertyName: 'ownUri' });
const compare = ({ changedList = statementList, changedGraph = graph } = {}) =>
	compareSides({
		source: readSource({ fileList: [{ sourceFileName: 'a.ttl', statementList: changedList }], iriByPrefix }),
		graph: readGraph(changedGraph),
	});

// --------------------------------------------------
// ALIKE, AND WHAT DIFFERS

checkEqual('all is there', compare(), { faultList: [], lostList: [], inventedList: [], leftOutCount: 0 });

const changeGraph = (stableId, changedByName) => compare({ changedGraph: changeNode(graph, stableId, changedByName) });
const changeEdge = (index, edge) => compare({ changedGraph: { ...graph, edgeList: graph.edgeList.with(index, edge) } });
const union = (listText) => `triple|<http://own/Shape> <o:union> ${listText}`;
const differenceTable = [
	['the order of a list', changeGraph(shape, { unionJson: '["http://own/B","http://own/A"]' }), [union('(<http://own/A> <http://own/B>)')], [union('(<http://own/B> <http://own/A>)')]],
	['one of two notes', changeGraph(shape, { noteList: '["One."]' }), ['triple|<http://own/Shape> <o:note> "Two."@en'], []],
	['another file', changeGraph(shape, { sourceFileName: 'b.ttl' }), [`file|${shape}|a.ttl`], [`file|${shape}|b.ttl`]],
	['a short name', changeGraph(thing, { termCurie: 'x:Thing' }), [`curie|${thing}|other:Thing`], [`curie|${thing}|x:Thing`]],
	['a property nobody reads', changeGraph(shape, { size: 1 }), [], [`unread|${shape}|size|1`]],
	['a link is another', changeEdge(5, makeEdge(`${shape} REFERENCES ${thing}`)), ['triple|<http://own/Shape> <o:parent> <http://other/Thing>'], [`unread|REFERENCES|${shape}|${thing}`]],
	['a blank node in no list', compare({ changedList: [...statementList, state(blankTerm('9'), 'o:note', textTerm('Lost.'))] }), ['triple|_:9 <o:note> "Lost."@en'], []],
];
differenceTable.forEach(([what, { faultList, lostList, inventedList }, lost, invented]) =>
	checkEqual(what, [faultList, lostList, inventedList], [[], lost, invented])
);

const brokenList = statementList.filter(({ subjectTerm, predicateIri }) => subjectTerm.blankNodeLabel !== '2' || predicateIri !== rdfIris.rest);
checkEqual('a list without an end is no list', compare({ changedList: brokenList }).inventedList, [union('(<http://own/A> <http://own/B>)')]);
checkEqual('a subject with two kinds', compare({ changedList: [...statementList, typed('http://own/Shape', 'o:Concept')] }).faultList, [
	'http://own/Shape: 2 of its statements decide the kind of node, not one',
]);

finish();
