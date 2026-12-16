'use strict';

const makeWalk = require('../walkTerms');
const vocabulary = require('../../../../pluginLib/vocabulary/vocabulary');
const { checkEqual, finish } = require('../../../../test/testKit');

const typeIri = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const termProfile = {
	namespaceIri: 'v:',
	nodeKindByTypeIri: { 'o:Class': { role: 'DmeClass', perStandardLabel: 'VClass' } },
	carriedTypeIriList: [],
	valueKindByName: { text: { termKind: 'literal' } },
	readingByPredicateIri: { 'o:comment': { carriedName: 'description', valueKind: 'text' }, 'o:parent': { edgeType: 'SUBCLASS_OF' } },
	namespacePredicateIriList: ['o:title'],
	knownMistakeList: [],
};
const state = (predicateIri, objectIri) => ({ predicateIri, lineNumber: 3, objectTerm: { termKind: 'iri', iri: objectIri } });
const describe = (lexicalForm) => ({ predicateIri: 'o:comment', objectTerm: { termKind: 'literal', lexicalForm } });

const walk = ({ statementListBySubjectIri, knownMistakeList = [] }) => {
	const callList = [];
	const { walkTerms } = makeWalk({ vocabulary, termProfile: { ...termProfile, knownMistakeList } });
	const graphKit = {
		rootStableId: 'v:',
		makeNode: (request) => callList.push(request),
		addEdge: ({ origin, edgeProperties, ...request }) => callList.push(Object.values(request).join(' ')),
	};
	const { faultList } = walkTerms({ statementListBySubjectIri, graphKit });
	return { callList, faultList };
};

const rightStatements = {
	'v:': [state('o:title', 'o:x')],
	'v:Unit': [state(typeIri, 'o:Class'), state('o:parent', 'v:Size')],
	'v:Size': [state(typeIri, 'o:Class'), describe('How big.')],
};
checkEqual('two terms, sorted', walk({ statementListBySubjectIri: rightStatements }), {
	callList: [
		{
			role: 'DmeClass',
			perStandardLabel: 'VClass',
			stableId: 'v:Size',
			name: 'Size',
			description: 'How big.',
			structural: { parentId: 'v:', path: 'Size' },
			carriedProperties: { rdfTypeList: '["o:Class"]' },
			origin: 'v:Size',
		},
		'HAS_CLASS v: v:Size',
		{
			role: 'DmeClass',
			perStandardLabel: 'VClass',
			stableId: 'v:Unit',
			name: 'Unit',
			description: undefined,
			structural: { parentId: 'v:', path: 'Unit' },
			carriedProperties: { rdfTypeList: '["o:Class"]' },
			origin: 'v:Unit',
		},
		'HAS_CLASS v: v:Unit',
		'SUBCLASS_OF v:Unit v:Size',
	],
	faultList: [],
});

checkEqual(
	'faults of the namespace, a term and the list of mistakes',
	walk({
		statementListBySubjectIri: { ...rightStatements, 'v:': [state('o:new', 'o:x')], 'v:Unit': [state(typeIri, 'o:Class'), state('o:new', 'o:x')] },
		knownMistakeList: [{ mistakeId: 'E1', subjectIri: 'v:Unit', predicateIri: 'o:parent', objectIri: 'v:Gone' }],
	}),
	{
		callList: [],
		faultList: [
			"line 3: o:new of the namespace isn't in the profile",
			"v:Unit: line 3: o:new isn't in the profile",
			"the known mistake E1 isn't in the source any more",
		],
	},
);

finish();
