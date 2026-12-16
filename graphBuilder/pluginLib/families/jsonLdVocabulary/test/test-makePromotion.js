'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');
const { loadPluginLib } = require('../../../pluginLib');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { pluginLib } = loadPluginLib({ pluginLibFolder: path.join(__dirname, '..', '..', '..') });
const sourceFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'vocabularyPromotion-'));

const promotion = pluginLib.families.jsonLdVocabulary.makePromotion({
	standardFacts: { sourceFileName: 'madeUp.json', stableUriPropertyName: 'muId' },
	vocabularyProfile: {
		nativePrefixList: ['mu'],
		nativeTermIdList: [],
		correspondencePrefixList: ['other'],
		statedInverseNameList: ['meta:domainFor'],
	},
});

// --------------------------------------------------
// THE SAME VOCABULARY TWICE, TYPED BY HAND: as the publisher writes it, and as a graph

const english = (text) => ({ 'en-US': text });
const entryList = [
	{
		'@id': 'mu:Person',
		'@type': 'rdfs:Class',
		'rdfs:label': english('Person'),
		'dct:description': english('A human'),
		'rdfs:comment': english('A human'),
		'vs:term_status': 'vs:stable',
		'meta:domainFor': ['mu:level'],
	},
	{
		'@id': 'mu:level',
		'@type': 'rdf:Property',
		'rdfs:label': english('Level'),
		'dct:description': english('How far'),
		'rdfs:comment': english('In years'),
		'vann:usageNote': english('Count'),
		'meta:changeHistory': 'http://h',
		'schema:domainIncludes': ['mu:Person', 'mu:Person'],
		'schema:rangeIncludes': ['xsd:string', 'xsd:string'],
		'meta:targetScheme': ['mu:Levels'],
		'owl:equivalentProperty': ['other:1'],
	},
	{ '@id': 'mu:Levels', '@type': 'skos:ConceptScheme', 'rdfs:label': english('Levels') },
	{ '@id': 'mu:one', '@type': 'skos:Concept', 'skos:prefLabel': english('One'), 'skos:inScheme': ['mu:Levels'], 'skos:broader': ['mu:Levels'] },
	{ '@id': 'x:y', '@type': 'rdfs:Class', odd: 1 },
];

const node = (stableId, role, propertyByName) => ({ stableId, role, propertyByName: { muId: stableId, path: 'a', crossRefs: '[]', ...propertyByName } });
const edge = (fromStableId, edgeType, toStableId, more = {}) => ({ fromStableId, edgeType, toStableId, propertyByName: { provenanceTier: 'structural', ...more } });
const nodeList = [
	node('root', 'DmeStandardRoot', { foreignTermEntryList: '[{"iri":"x:y","statements":{"@type":"rdfs:Class","odd":1}}]' }),
	node('mu:Person', 'DmeClass', { name: 'Person', description: 'A human', status: 'stable' }),
	node('mu:level', 'DmeProperty', {
		name: 'Level',
		description: 'How far',
		rdfsComment: 'In years',
		usageNote: 'Count',
		changeHistoryUrl: 'http://h',
		domainCount: 1,
		rangeDatatypeList: ['xsd:string'],
		crossRefs: '[{"raw":"xsd:string","locator":"schema:rangeIncludes"},{"raw":"xsd:string","locator":"schema:rangeIncludes"}]',
		declaredCorrespondenceList: '[{"predicate":"owl:equivalentProperty","target":"other:1"}]',
	}),
	node('mu:Levels', 'DmeOptionSet', { name: 'Levels' }),
	node('mu:one', 'DmeOptionValue', { name: 'One', nativeDeclarationAnomalyList: '[{"predicate":"skos:broader","target":"mu:Levels"}]' }),
	node('text', 'DmeEmbedText', { name: 'anything' }),
];
const edgeList = [
	edge('root', 'HAS_CLASS', 'mu:Person'),
	edge('mu:Person', 'HAS_PROPERTY', 'mu:level'),
	edge('mu:level', 'HAS_OPTION_SET', 'mu:Levels'),
	edge('mu:Levels', 'HAS_VALUE', 'mu:one'),
	edge('text', 'EMBEDS_TEXT_OF', 'mu:one'),
];

// --------------------------------------------------
// BOTH SAY THE SAME

const taskList = new taskListPlus();

taskList.push((args, next) => {
	fs.writeFileSync(path.join(sourceFolder, 'madeUp.json'), JSON.stringify({ '@graph': entryList }));
	promotion.readSourceStatements({ sourceFolder }, (err, { statementByKey }) => next(err, { ...args, sourceKeyList: [...statementByKey.keys()].sort() }));
});

const readGraphKeys = (graph, callback) =>
	promotion.readGraphStatements({ nodeList, edgeList, ...graph }, (err, { statementByKey }) => callback(err, [...statementByKey.keys()].sort()));

taskList.push((args, next) => {
	checkEqual('what the source says', args.sourceKeyList, [
		'foreign|x:y|{"@type":"rdfs:Class","odd":1}',
		'term|mu:Levels|@type|skos:ConceptScheme',
		'term|mu:Levels|rdfs:label|Levels',
		'term|mu:Person|@type|rdfs:Class',
		'term|mu:Person|description|A human',
		'term|mu:Person|meta:domainFor|mu:level',
		'term|mu:Person|rdfs:label|Person',
		'term|mu:Person|vs:term_status|vs:stable',
		'term|mu:level|@type|rdf:Property',
		'term|mu:level|description|How far',
		'term|mu:level|meta:changeHistory|http://h',
		'term|mu:level|meta:targetScheme|mu:Levels',
		'term|mu:level|owl:equivalentProperty|other:1',
		'term|mu:level|rdfs:comment|In years',
		'term|mu:level|rdfs:label|Level',
		'term|mu:level|schema:domainIncludes|mu:Person',
		'term|mu:level|schema:rangeIncludes|xsd:string',
		'term|mu:level|vann:usageNote|Count',
		'term|mu:one|@type|skos:Concept',
		'term|mu:one|skos:broader|mu:Levels',
		'term|mu:one|skos:inScheme|mu:Levels',
		'term|mu:one|skos:prefLabel|One',
	]);
	readGraphKeys({}, (err, graphKeyList) => {
		checkEqual('the graph says the same', [err, graphKeyList], ['', args.sourceKeyList]);
		next('', args);
	});
});

// --------------------------------------------------
// WHAT THE GRAPH SAYS AND THE SOURCE DOESN'T

const changeNode = (stableId, changes) => ({
	nodeList: nodeList.map((each) => (each.stableId === stableId ? { ...each, propertyByName: { ...each.propertyByName, ...changes } } : each)),
});
const addEdge = (more) => ({ edgeList: [...edgeList, more] });
const inventedCaseList = [
	['an unknown property', changeNode('mu:one', { colour: 'red' }), 'unread|mu:one|colour|"red"'],
	['a datatype said alone', changeNode('mu:level', { rangeDatatypeList: ['xsd:string', 'xsd:int'] }), 'term|mu:level|schema:rangeIncludes|xsd:int'],
	['an unknown role', { nodeList: [...nodeList, node('mu:z', 'DmeThing', {})] }, 'unread|mu:z|DmeThing'],
	['an edge without a rule', addEdge(edge('mu:one', 'HAS_VALUE', 'mu:Person')), 'unread|HAS_VALUE|mu:one|mu:Person'],
	['an edge with another locator', addEdge(edge('mu:level', 'REFERENCES', 'mu:Person', { locator: 'x' })), 'unread|REFERENCES|mu:level|mu:Person'],
	['a property of an edge', addEdge(edge('mu:level', 'INVERSE_OF', 'mu:level', { colour: 'red' })), 'unread|INVERSE_OF|mu:level|mu:level|colour|"red"'],
	['no edge from the root', { edgeList: edgeList.slice(1) }, 'unread|mu:Person|edges from the root: 0, not 1'],
	['an edge from the root twice', addEdge(edgeList[0]), 'unread|mu:Person|edges from the root: 2, not 1'],
	['an edge from the root to what another term holds', addEdge(edge('root', 'HAS_PROPERTY', 'mu:level')), 'unread|mu:level|edges from the root: 1, not 0'],
	['the wrong edge from the root', addEdge(edge('root', 'HAS_VALUE', 'mu:Person')), 'unread|HAS_VALUE|root|mu:Person'],
];
inventedCaseList.forEach(([what, graph, expectedKey]) => {
	taskList.push((args, next) => {
		readGraphKeys(graph, (err, graphKeyList) => {
			checkIncludes(what, graphKeyList.filter((statementKey) => !args.sourceKeyList.includes(statementKey)).join('\n'), expectedKey);
			next('', args);
		});
	});
});

// --------------------------------------------------
// WHAT STOPS IT

const faultCaseList = [
	['an edge to nothing', addEdge(edge('mu:one', 'HAS_VALUE', 'mu:gone')), 'the edge HAS_VALUE mu:one mu:gone leads nowhere'],
	['the same edge twice', addEdge(edgeList[1]), 'is there twice'],
];
faultCaseList.forEach(([what, graph, expectedText]) => {
	taskList.push((args, next) => {
		readGraphKeys(graph, (err) => {
			checkIncludes(what, err, expectedText);
			next('', args);
		});
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(sourceFolder, { recursive: true });
	finish(err);
});
