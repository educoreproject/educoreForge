'use strict';

const makeWalk = require('../walkOntology');
const findVersion = require('../findVersion');
const rdfIris = require('../rdfIris.json');
const vocabulary = require('../../../../pluginLib/vocabulary/vocabulary');
const { checkEqual, finish } = require('../../../../test/testKit');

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
	carriedTypeIriList: [],
	readingByPredicateIri: { 'o:parent': { link: { edgeType: 'SUBCLASS_OF' } } },
};
const state = (subjectIri, predicateIri, objectIri) => ({
	subjectTerm: { termKind: 'iri', iri: subjectIri },
	predicateIri,
	objectTerm: { termKind: 'iri', iri: objectIri },
	lineNumber: 4,
});
const typed = (subjectIri, typeIri) => state(subjectIri, rdfIris.type, typeIri);

const walk = (...statementListList) => {
	const callList = [];
	const graphKit = {
		rootStableId: 'root',
		makeNode: (request) => callList.push(request),
		addEdge: ({ origin, edgeProperties, ...request }) => callList.push(request),
		addOptionValue: (request) => callList.push(request),
	};
	const fileList = statementListList.map((statementList, index) => ({ sourceFileName: `${index + 1}.ttl`, statementList }));
	const iriByPrefix = { own: 'http://own/', other: 'http://other/', inner: 'http://other/inner/' };
	const { faultList } = makeWalk({ vocabulary, sourceProfile }).walkOntology({ parsed: { fileList, iriByPrefix }, graphKit });
	return { callList, faultList };
};

// --------------------------------------------------
// TWO FILES

const firstFile = [
	typed('http://own/doc', 'o:Header'),
	typed('http://own/Shape', 'o:Class'),
	state('http://own/Shape', 'o:parent', 'http://other/Thing'),
	typed('http://own/Kinds', 'o:Scheme'),
	typed('http://own/round', 'o:Concept'),
	state('http://own/round', rdfIris.inScheme, 'http://own/Kinds'),
	typed('http://other/Thing', 'o:Class'),
];
const { callList, faultList } = walk(firstFile, [typed('http://own/doc2', 'o:Header')]);
checkEqual('no faults', faultList, []);
checkEqual(
	'the nodes, sorted by ID',
	callList.filter(({ name }) => name).map(({ stableId, perStandardLabel, name, structural }) => [stableId, perStandardLabel, name, structural]),
	[
		['b/other:Thing', 'Borrowed', 'Thing', { parentId: 'own:doc', path: 'b/other:Thing' }],
		['own:Kinds', 'Scheme', 'Kinds', { parentId: 'root', path: 'own:Kinds' }],
		['own:Shape', 'Class', 'Shape', { parentId: 'root', path: 'own:Shape' }],
		['own:doc', 'Header', 'doc', { parentId: 'root', path: 'own:doc' }],
		['own:doc2', 'Header', 'doc2', { parentId: 'root', path: 'own:doc2' }],
		[undefined, 'Concept', 'round', undefined],
	],
);
checkEqual(
	'the edges',
	callList.filter(({ edgeType }) => edgeType).map(({ edgeType, fromStableId, toStableId }) => [fromStableId, edgeType, toStableId].join(' ')),
	[
		'own:doc HAS_SUPPORT b/other:Thing',
		'root HAS_OPTION_SET own:Kinds',
		'root HAS_CLASS own:Shape',
		'own:Shape SUBCLASS_OF b/other:Thing',
		'root HAS_SUPPORT own:doc',
		'root HAS_SUPPORT own:doc2',
	],
);
checkEqual('a concept', callList.find(({ name }) => name === 'round'), {
	perStandardLabel: 'Concept',
	name: 'round',
	description: undefined,
	carriedProperties: { termIri: 'http://own/round', sourceFileName: '1.ttl', rdfTypeList: '["o:Concept"]' },
	origin: '1.ttl own:round',
	optionSetStableId: 'own:Kinds',
	optionValueStableId: 'own:round',
	path: 'own:round',
	owningName: 'Kinds',
});
checkEqual('a borrowed term says what it is called elsewhere', callList[0].carriedProperties, {
	termIri: 'http://other/Thing',
	termCurie: 'other:Thing',
	sourceFileName: '1.ttl',
	rdfTypeList: '["o:Class"]',
});

// --------------------------------------------------
// FAULTS

const aConcept = typed('http://own/round', 'o:Concept');
const aShape = typed('http://own/Shape', 'o:Class');
const faultTable = [
	['two files for one subject', [[aShape], [aShape]], 'http://own/Shape: two files describe it'],
	['no prefix', [[typed('http://new/a', 'o:Class')]], 'http://new/a: 0 prefixes fit it, not one'],
	['two prefixes', [[typed('http://other/inner/a', 'o:Class')]], 'http://other/inner/a: 2 prefixes fit it, not one'],
	['a concept without a scheme', [[aConcept]], 'http://own/round: a concept is in exactly one scheme, and this one is in none'],
	[
		'a concept in a class',
		[[aConcept, aShape, state('http://own/round', rdfIris.inScheme, 'http://own/Shape')]],
		'http://own/round: a concept is in exactly one scheme, and this one is in http://own/Shape',
	],
	[
		'a class in a scheme',
		[[aShape, state('http://own/Shape', rdfIris.inScheme, 'http://own/Kinds')]],
		"http://own/Shape: it is in a scheme, but isn't a concept",
	],
	['no header for a borrowed term', [[typed('http://other/Thing', 'o:Class')]], '1.ttl: no header to hold http://other/Thing'],
	['a predicate nobody knows', [[aShape, state('http://own/Shape', 'o:new', 'x')]], "http://own/Shape: line 4: o:new with a link isn't in the profile"],
];
faultTable.forEach(([what, fileList, fault]) => checkEqual(what, walk(...fileList), { callList: [], faultList: [fault] }));

// --------------------------------------------------
// THE VERSION

const version = (...iriList) =>
	findVersion({
		versionFileName: '1.ttl',
		fileList: [{ sourceFileName: '1.ttl', statementList: iriList.map((iri) => state('http://own/doc', rdfIris.versionIri, iri)) }],
	});
checkEqual('its version', version('http://own/doc/0.4'), { err: '', version: '0.4' });
checkEqual('no version', version(), { err: '1.ttl has 0 version IRIs, not one' });

finish();
