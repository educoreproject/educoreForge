'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');
const { loadPluginLib } = require('../../../pluginLib');

const { pluginLib } = loadPluginLib({ pluginLibFolder: path.join(__dirname, '..', '..', '..') });
const testFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'jsonLdVocabulary-'));

const forge = pluginLib.families.jsonLdVocabulary.makeForge({
	standardFacts: { standardSource: 'MADEUP', sourceFileName: 'madeUp.json' },
	vocabularyProfile: {
		descriptionSubject: 'Made up',
		nativePrefixList: ['mu'],
		nativeTermIdList: ['schema:value'],
		correspondencePrefixList: ['other'],
		perStandardLabelByRole: { DmeClass: 'MuClass', DmeProperty: 'MuProperty', DmeOptionSet: 'MuScheme', DmeOptionValue: 'MuConcept' },
	},
});

// --------------------------------------------------
// A SOURCE TYPED BY HAND

const english = (text) => ({ 'en-US': text });
const isClass = { '@type': 'rdfs:Class' };
const isProperty = { '@type': 'rdf:Property' };
const isScheme = { '@type': 'skos:ConceptScheme' };
const isConcept = { '@type': 'skos:Concept' };

const entryList = [
	{ '@id': 'mu:Person', ...isClass, 'rdfs:label': english('Person'), 'rdfs:comment': english('A human'), 'vs:term_status': 'vs:stable' },
	{ '@id': 'mu:Pupil', ...isClass, 'rdfs:label': english('Pupil'), 'rdfs:subClassOf': ['mu:Person', 'schema:Person'] },
	{
		'@id': 'mu:level',
		...isProperty,
		'rdfs:label': english('Level'),
		'dct:description': english('How far'),
		'rdfs:comment': english('In years'),
		'schema:domainIncludes': ['mu:Pupil', 'mu:Pupil', 'mu:Person'],
		'schema:rangeIncludes': ['xsd:string', 'mu:Missing'],
		'meta:targetScheme': ['mu:Levels'],
	},
	{ '@id': 'schema:value', ...isProperty, 'rdfs:label': english('Value') },
	{ '@id': 'mu:Levels', ...isScheme, 'rdfs:label': english('Levels') },
	{ '@id': 'mu:Unused', ...isScheme, 'rdfs:label': english('Unused') },
	{ '@id': 'mu:first', ...isConcept, 'skos:prefLabel': english('First'), 'skos:inScheme': ['mu:Levels'], 'skos:broader': ['mu:Unused'] },
	{ '@id': 'mu:second', ...isConcept, 'skos:prefLabel': english('Second'), 'skos:inScheme': ['mu:Levels'], 'skos:narrowMatch': ['other:2'] },
	{ '@id': 'schema:Person', ...isClass, 'odd:statement': 1 },
];

const readEntries = (graph, callback) => {
	const sourcePath = path.join(testFolder, 'madeUp.json');
	fs.writeFileSync(sourcePath, JSON.stringify({ '@graph': graph }));
	forge.readSource({ sourcePath }, callback);
};

const nodeByStableId = {};
const edgeList = [];
const graphKit = {
	rootStableId: 'mu:root',
	makeNode: (node) => {
		nodeByStableId[node.stableId] = node;
	},
	addEdge: ({ edgeType, fromStableId, toStableId }) => edgeList.push(`${fromStableId} ${edgeType} ${toStableId}`),
};

const taskList = new taskListPlus();

// --------------------------------------------------
// WHAT IT MAKES

taskList.push((args, next) => readEntries(entryList, (err, { parsed }) => next(err, { ...args, parsed })));

taskList.push((args, next) => forge.buildGraph({ parsed: args.parsed, graphKit }, (err) => next(err, args)));

taskList.push((args, next) => {
	checkEqual('the edges', edgeList.sort(), [
		'mu:Levels HAS_VALUE mu:first',
		'mu:Levels HAS_VALUE mu:second',
		'mu:Person HAS_PROPERTY mu:level',
		'mu:Pupil HAS_PROPERTY mu:level',
		'mu:Pupil SUBCLASS_OF mu:Person',
		'mu:level HAS_OPTION_SET mu:Levels',
		'mu:root HAS_CLASS mu:Person',
		'mu:root HAS_CLASS mu:Pupil',
		'mu:root HAS_OPTION_SET mu:Unused',
		'mu:root HAS_PROPERTY schema:value',
	]);
	checkEqual('a property is under its first class', nodeByStableId['mu:level'].structural, {
		parentId: 'mu:Pupil',
		path: 'Pupil.Level',
		owningName: 'Pupil',
	});
	checkEqual('a property without a class is under the standard', nodeByStableId['schema:value'].structural, {
		parentId: 'mu:root',
		path: 'MADEUP.Value',
		owningName: 'MADEUP',
	});
	checkEqual('what a property keeps', nodeByStableId['mu:level'].carriedProperties, {
		domainCount: 3,
		rangeDatatypeList: ['xsd:string'],
		rdfsComment: 'In years',
		crossRefs: '[{"raw":"xsd:string","locator":"schema:rangeIncludes"},{"raw":"mu:Missing","locator":"schema:rangeIncludes"}]',
	});
	checkEqual('the description is not kept twice', nodeByStableId['mu:Person'].carriedProperties, { status: 'stable' });
	checkEqual('a slip of the publisher', nodeByStableId['mu:first'].carriedProperties, {
		nativeDeclarationAnomalyList: '[{"predicate":"skos:broader","target":"mu:Unused"}]',
	});
	checkEqual('a stated correspondence', nodeByStableId['mu:second'].carriedProperties, {
		declaredCorrespondenceList: '[{"predicate":"skos:narrowMatch","target":"other:2"}]',
	});
	next('', args);
});

taskList.push((args, next) => {
	forge.describeRoot({ parsed: args.parsed }, (err, { description, extraProperties }) => {
		checkEqual('the root', [description, extraProperties.foreignTermEntryList], [
			'Made up — 2 classes, 2 properties, 2 concept schemes, 2 concepts',
			'[{"iri":"schema:Person","statements":{"@type":"rdfs:Class","odd:statement":1}}]',
		]);
		next(err, args);
	});
});

// --------------------------------------------------
// WHAT IT STOPS AT

const [person] = entryList;
const faultCaseList = [
	[{ ...person, 'mu:strange': 'x' }, 'the statement mu:strange has no rule'],
	[{ ...person, '@type': 'owl:Thing' }, 'the type "owl:Thing" has no rule'],
	[{ ...person, '@id': 'no prefix' }, `an entry's @id is "no prefix"`],
	[{ '@id': 'mu:Person', ...isClass }, 'mu:Person: it has no name'],
	[{ ...person, 'rdfs:label': { fr: 'Personne' } }, `rdfs:label isn't a languageMap with en-US alone`],
	[{ ...person, 'rdfs:label': { 'en-US': 'Person', fr: 'Personne' } }, `rdfs:label isn't a languageMap with en-US alone`],
	[null, 'entry 0 of @graph is null'],
	[{ ...person, 'rdfs:subClassOf': 'mu:X' }, `rdfs:subClassOf isn't a referenceList`],
];
faultCaseList.forEach(([entry, expectedText]) => {
	taskList.push((args, next) => {
		readEntries([entry], (err) => {
			checkIncludes(expectedText, err, expectedText);
			next('', args);
		});
	});
});

// References between its own terms that would be lost
const [pupil, level, levels, first] = ['mu:Pupil', 'mu:level', 'mu:Levels', 'mu:first'].map((termId) =>
	entryList.find((entry) => entry['@id'] === termId)
);
const referenceCaseList = [
	['no rule', [person, { ...pupil, 'owl:equivalentClass': ['mu:Person'] }], 'mu:Pupil owl:equivalentClass mu:Person: no rule for a DmeClass that refers so to a DmeClass'],
	['a rule, for a target of another kind', [{ ...pupil, 'rdfs:subClassOf': ['mu:level'] }, { ...level, 'schema:domainIncludes': [] }], 'mu:Pupil rdfs:subClassOf mu:level: no rule for a DmeClass that refers so to a DmeProperty'],
	['said from the other end only', [level, { ...levels, 'meta:hasConcept': ['mu:level'] }], "mu:Levels meta:hasConcept mu:level: mu:level doesn't say so with skos:inScheme"],
	['said from both ends', [{ ...levels, 'meta:hasConcept': ['mu:first'] }, first], ''],
];
referenceCaseList.forEach(([what, graph, expectedText]) => {
	taskList.push((args, next) => {
		readEntries(graph, (err) => {
			(expectedText ? checkIncludes : checkEqual)(what, err, expectedText);
			next('', args);
		});
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	checkEqual('no error', err, '');
	fs.rmSync(testFolder, { recursive: true });
	finish();
});
