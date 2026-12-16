'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { loadPluginLib } = require('../../../pluginLib/pluginLib');
const makeForge = require('../forge');

const { pluginLib } = loadPluginLib({ pluginLibFolder: path.join(__dirname, '..', '..', '..', 'pluginLib') });
const forge = makeForge({ pluginLib });
const sourcePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cedsForge-')), 'small.rdf');

// --------------------------------------------------
// A SOURCE TYPED BY HAND: one term of each kind

const terms = 'https://w3id.org/CEDStandards/terms/';
const changeVersion = 'http://example.org/words#changeVersion';

const link = (statementName, iri) => `<${statementName} rdf:resource="${iri}"/>`;
const entity = ({ element, id, name, statements = '' }) =>
	`<${element} rdf:about="${terms}${id}"><dc:identifier>${id}</dc:identifier><rdfs:label>${name}</rdfs:label>${statements}</${element}>`;

const personStatements = [
	'<dc:description>A human</dc:description><dc:description>A human</dc:description><dc:alternative></dc:alternative>',
	'<rdfs:subClassOf><owl:Restriction><owl:onProperty rdf:resource="x:on"/><owl:allValuesFrom rdf:resource="x:all"/></owl:Restriction></rdfs:subClassOf>',
	'<editHistory rdf:parseType="Collection"><editHistoryEntry><changeVersion>13</changeVersion></editHistoryEntry></editHistory>',
].join('');
const sexStatements = [
	link('schema:domainIncludes', `${terms}C000001`),
	link('schema:rangeIncludes', `${terms}C000002`),
	'<maxLength rdf:datatype="x:int">30</maxLength><minInclusive>0.5</minInclusive>',
].join('');

const person = entity({ element: 'rdfs:Class', id: 'C000001', name: 'Person', statements: personStatements });
const sexes = entity({
	element: 'owl:Class',
	id: 'C000002',
	name: 'Sexes',
	statements: link('rdf:type', 'http://www.w3.org/2004/02/skos/core#ConceptScheme') + link('rdfs:subClassOf', `${terms}C000001`),
});
const sex = entity({ element: 'rdf:Property', id: 'P000003', name: 'Has Sex', statements: sexStatements });
const male = entity({ element: 'owl:NamedIndividual', id: 'NI000002000004', name: 'Male', statements: link('skos:inScheme', `${terms}C000002`) });
const word = `<owl:AnnotationProperty rdf:about="${changeVersion}">${link('schema:domainIncludes', 'x:a')}</owl:AnnotationProperty>`;
const version = '<owl:Ontology rdf:about="x:o"><owl:versionInfo>7.1</owl:versionInfo></owl:Ontology>';

const namespaces = ['rdf', 'rdfs', 'owl', 'dc', 'schema', 'skos'].map((prefix) => `xmlns:${prefix}="x:${prefix}"`).join(' ');
const readTerms = (elementList, callback) => {
	fs.writeFileSync(sourcePath, `<rdf:RDF ${namespaces}>${elementList.join('\n')}</rdf:RDF>`);
	forge.readSource({ sourcePath }, callback);
};

const nodeByStableId = {};
const edgeList = [];
const shorten = (iri) => iri.replace(terms, '');
const graphKit = {
	rootStableId: 'root',
	makeNode: (node) => {
		nodeByStableId[shorten(node.stableId)] = node;
	},
	addEdge: ({ edgeType, fromStableId, toStableId }) => edgeList.push(`${shorten(fromStableId)} ${edgeType} ${shorten(toStableId)}`),
};

const taskList = new taskListPlus();

// --------------------------------------------------
// WHAT IT MAKES

taskList.push((args, next) => readTerms([version, person, sexes, sex, male, word], (err, { parsed } = {}) => next(err, { ...args, parsed })));

taskList.push((args, next) => {
	forge.describeSource({ parsed: args.parsed }, (err, { selfDescribedVersion }) => {
		checkEqual('the version it states', selfDescribedVersion, '7.1');
		next(err, args);
	});
});

taskList.push((args, next) => forge.buildGraph({ parsed: args.parsed, versionFacts: { version: '7.1' }, graphKit }, (err) => next(err, args)));

taskList.push((args, next) => {
	checkEqual('the edges', edgeList, [
		'root HAS_CLASS C000001',
		'C000001 HAS_EDIT_HISTORY C000001#editHistory/0',
		'C000001 HAS_RESTRICTION C000001#restriction/0',
		'C000002 SUBCLASS_OF C000001',
		'C000001 HAS_PROPERTY P000003',
		'P000003 HAS_OPTION_SET C000002',
		'C000002 HAS_VALUE NI000002000004',
		`root HAS_SUPPORT ${changeVersion}`,
	]);
	const { C000001, C000002, P000003, NI000002000004 } = nodeByStableId;
	checkEqual('what is said twice is kept once', C000001.description, 'A human');
	checkEqual('what each is', [C000001, C000002, P000003, NI000002000004].map(({ role, carriedProperties }) => [role, carriedProperties.cedsId]), [
		['DmeClass', 'C000001'],
		['DmeOptionSet', 'OS000002'],
		['DmeProperty', 'P000003'],
		['DmeOptionValue', 'OV000002000004'],
	]);
	checkEqual('where a value is', NI000002000004.structural, { parentId: `${terms}C000002`, path: 'Sexes.Male', owningName: 'Sexes' });
	checkEqual('what a property carries', P000003.carriedProperties, {
		maxLength: 30,
		minInclusive: '0.5',
		cedsId: 'P000003',
		cedsOriginalAnchorPropertyName: 'dc:identifier',
		crossRefs: '[{"system":"ceds","id":"P000003","raw":"P000003","locator":"dc:identifier"}]',
		hubName: 'CEDS',
		hubVersion: '7.1',
		canonicalKey: 'P000003',
		domainId: 'C000001',
		rangeOptionSetId: 'OS000002',
		rangeClassId: undefined,
		rangeDatatype: undefined,
		dataType: undefined,
		foreignRangeRefs: undefined,
		allDomainIds: ['C000001'],
		allDomainNames: ['Person'],
	});
	checkEqual('a change', nodeByStableId['C000001#editHistory/0'].carriedProperties, { sequence: 0, ownerCedsId: 'C000001', changeVersion: '13' });
	checkEqual('a restriction', nodeByStableId['C000001#restriction/0'].carriedProperties, {
		sequence: 0,
		ownerCedsId: 'C000001',
		onProperty: 'x:on',
		allValuesFrom: 'x:all',
	});
	checkEqual('a word of the ontology', nodeByStableId[changeVersion].carriedProperties, {
		cedsId: 'VTchangeVersion',
		cedsIdIsMinted: true,
		isMetaVocabulary: true,
		sourceElementName: 'owl:AnnotationProperty',
		localName: 'changeVersion',
		allDomainIds: ['x:a'],
		domainId: 'x:a',
	});
	next('', args);
});

// --------------------------------------------------
// WHAT IT STOPS AT

const classWith = (statements) => entity({ element: 'rdfs:Class', id: 'C000001', name: 'Person', statements });
const propertyWith = (statements) => entity({ element: 'rdf:Property', id: 'P000003', name: 'Has Sex', statements });
const toText = link('schema:rangeIncludes', 'http://www.w3.org/2001/XMLSchema#string');
const faultCaseList = [
	['an unknown statement', [classWith('<odd>1</odd>')], 'C000001: the statement odd has no rule'],
	['an unknown element', [entity({ element: 'owl:Thing', id: 'C000001', name: 'Person' })], 'the element owl:Thing has no rule'],
	['an unknown attribute', [classWith('<rdfs:comment xml:lang="en">a</rdfs:comment>')], 'the attribute xml:lang of rdfs:comment has no rule'],
	['two names', [classWith('<rdfs:label>Human</rdfs:label>')], 'it has 2 names'],
	['an ID of another kind', [entity({ element: 'rdfs:Class', id: 'P000001', name: 'Person' })], 'P000001 is no ID of a class'],
	['not a count', [classWith('<maxLength>many</maxLength>')], 'maxLength isn\'t a count: "many"'],
	['an unknown part of a change', [classWith('<editHistory><editHistoryEntry><odd>1</odd></editHistoryEntry></editHistory>')], 'odd inside editHistoryEntry has no rule'],
	['a class without its identifier', [`<owl:Class rdf:about="${terms}C000001"><rdfs:label>Person</rdfs:label></owl:Class>`], 'C000001: it has no identifier'],
	['a word with two names', [`<owl:Class rdf:about="x:w"><rdfs:label>a</rdfs:label><rdfs:label>b</rdfs:label></owl:Class>`], 'x:w: it has 2 names'],
	['a range on a class', [classWith(toText)], 'schema:rangeIncludes means nothing on a class'],
	['a parent class on a word', [`<owl:Class rdf:about="x:w">${link('rdfs:subClassOf', 'x:v')}</owl:Class>`], 'rdfs:subClassOf means nothing on a vocabularyTerm'],
	['no range', [propertyWith('')], 'it has 0 of what it must have one of: range'],
	['a range that is not there', [propertyWith(link('schema:rangeIncludes', `${terms}C999999`))], 'C999999, its range, is no option set or class of this file'],
	['a domain that is not there', [propertyWith(toText + link('schema:domainIncludes', `${terms}C999999`))], 'C999999, its domain, is no class of this file'],
	['a value in a class', [person, entity({ element: 'owl:NamedIndividual', id: 'NI000002000004', name: 'Male', statements: link('skos:inScheme', `${terms}C000001`) })], 'C000001, its option set, is no optionSet of this file'],
	['a range elsewhere is no fault', [propertyWith(link('schema:rangeIncludes', 'x:elsewhere'))], ''],
];
faultCaseList.forEach(([what, elementList, expectedText]) => {
	taskList.push((args, next) => {
		readTerms(elementList, (err) => {
			(expectedText ? checkIncludes : checkEqual)(what, err, expectedText);
			next('', args);
		});
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(path.dirname(sourcePath), { recursive: true });
	finish(err);
});
