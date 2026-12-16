'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { loadPluginLib } = require('../../../pluginLib/pluginLib');
const makePromotion = require('../promotion');
const { sourceFileName } = require('../standardFacts.json');
const { namespaceByAttributeName } = require('../lib/promotion/rebuildRules.json');

const { pluginLib } = loadPluginLib({ pluginLibFolder: path.join(__dirname, '..', '..', '..', 'pluginLib') });
const promotion = makePromotion({ pluginLib });
const sourceFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'cedsPromotion-'));

// --------------------------------------------------
// THE SAME ONTOLOGY TWICE, TYPED BY HAND: as the publisher writes it, and as a graph

const terms = 'https://w3id.org/CEDStandards/terms/';
const token = 'http://www.w3.org/2001/XMLSchema#token';
const trueText = 'rdf:datatype="http://www.w3.org/2001/XMLSchema#boolean">true<';
const entity = ({ element, id, name, inside = '' }) =>
	`<${element} rdf:about="${terms}${id}"><dc:identifier rdf:datatype="${token}">${id}</dc:identifier><rdfs:label>${name}</rdfs:label>${inside}</${element}>`;
const link = (tag, iri) => `<${tag} rdf:resource="${iri}"/>`;

const elementList = [
	`<owl:Ontology rdf:about="${terms}"><owl:versionInfo>7</owl:versionInfo></owl:Ontology>`,
	entity({
		element: 'rdfs:Class',
		id: 'C000001',
		name: 'Person',
		inside: [
			'<dc:description>Flesh &amp; &lt;blood&gt;\n  twice</dc:description><dc:description>Flesh &amp; &lt;blood&gt; twice</dc:description>',
			`<rdfs:subClassOf><owl:Restriction>${link('owl:onProperty', 'x:on')}${link('owl:allValuesFrom', 'x:all')}</owl:Restriction></rdfs:subClassOf>`,
			`<editHistory rdf:parseType="Collection"><editHistoryEntry><changeVersion>13</changeVersion><changeNew ${trueText}/changeNew></editHistoryEntry>`,
			`<editHistoryEntry><changeVersion>14</changeVersion><changeNew ${trueText}/changeNew></editHistoryEntry></editHistory>`,
		].join(''),
	}),
	entity({ element: 'rdfs:Class', id: 'C000009', name: 'Pupil', inside: link('rdfs:subClassOf', `${terms}C000001`) }),
	entity({ element: 'owl:Class', id: 'C000002', name: 'Sexes', inside: link('rdf:type', 'x:scheme') }),
	entity({
		element: 'rdf:Property',
		id: 'P000003',
		name: 'Has Sex',
		inside: [link('schema:domainIncludes', `${terms}C000001`), link('schema:domainIncludes', `${terms}C000009`), link('schema:rangeIncludes', `${terms}C000002`), '<maxLength>30</maxLength>'].join(''),
	}),
	entity({ element: 'rdf:Property', id: 'P000004', name: 'Has Age', inside: link('schema:rangeIncludes', 'http://www.w3.org/2001/XMLSchema#integer') }),
	entity({ element: 'owl:NamedIndividual', id: 'NI000005', name: 'Male', inside: link('skos:inScheme', `${terms}C000002`) }),
	`<owl:AnnotationProperty rdf:about="x:word">${link('schema:domainIncludes', 'x:a')}${link('rdfs:isDefinedBy', 'x:b')}</owl:AnnotationProperty>`,
];

const node = (id, role, propertyByName) => ({
	stableId: id.includes(':') ? id : `${terms}${id}`,
	role,
	propertyByName: { path: 'a', depth: 1, searchText: 'a', ...propertyByName },
});
const entityNode = (id, role, propertyByName) =>
	node(id, role, { cedsId: id, crossRefs: JSON.stringify([{ raw: id, locator: 'dc:identifier' }]), ...propertyByName });
const nodeList = [
	node('', 'DmeStandardRoot', { version: '7' }),
	entityNode('C000001', 'DmeClass', { name: 'Person', description: 'Flesh & <blood> twice' }),
	entityNode('C000009', 'DmeClass', { name: 'Pupil' }),
	entityNode('C000002', 'DmeOptionSet', { name: 'Sexes', declaredTypes: ['x:scheme'] }),
	entityNode('P000003', 'DmeProperty', { name: 'Has Sex', allDomainIds: ['C000001', 'C000009'], maxLength: 30 }),
	entityNode('P000004', 'DmeProperty', { name: 'Has Age', dataType: 'integer', rangeDatatype: 'integer' }),
	entityNode('NI000005', 'DmeOptionValue', { name: 'Male' }),
	node('x:word', 'DmeVocabularyTerm', { sourceElementName: 'owl:AnnotationProperty', allDomainIds: ['x:a'], isDefinedBy: 'x:b' }),
	node('C000001#editHistory/1', 'DmeEditHistoryEntry', { name: 'b', sequence: 1, changeVersion: '14', changeNew: 'true' }),
	node('C000001#editHistory/0', 'DmeEditHistoryEntry', { name: 'a', sequence: 0, changeVersion: '13', changeNew: 'true' }),
	node('C000001#restriction/0', 'DmeRestriction', { name: 'c', sequence: 0, onProperty: 'x:on', allValuesFrom: 'x:all' }),
	node('card', 'HubReference', { anything: 1 }),
];
const longId = (id) => (id.includes(':') ? id : `${terms}${id}`);
const edge = (from, edgeType, to, more = {}) => ({
	fromStableId: longId(from),
	edgeType,
	toStableId: longId(to),
	propertyByName: { provenanceTier: 'structural', ...more },
});
const edgeList = [
	edge('', 'HAS_CLASS', 'C000001'),
	edge('', 'HAS_CLASS', 'C000009'),
	edge('C000009', 'SUBCLASS_OF', 'C000001'),
	edge('C000001', 'HAS_PROPERTY', 'P000003'),
	edge('P000003', 'HAS_OPTION_SET', 'C000002'),
	edge('', 'HAS_PROPERTY', 'P000004'),
	edge('C000002', 'HAS_VALUE', 'NI000005'),
	edge('', 'HAS_SUPPORT', 'x:word'),
	edge('C000001', 'HAS_EDIT_HISTORY', 'C000001#editHistory/1'),
	edge('C000001', 'HAS_EDIT_HISTORY', 'C000001#editHistory/0'),
	edge('C000001', 'HAS_RESTRICTION', 'C000001#restriction/0'),
	edge('P000003', 'HAS_CARD', 'card'),
];

// --------------------------------------------------
// READERS

const readSourceText = (text, callback) => {
	fs.writeFileSync(path.join(sourceFolder, sourceFileName), text);
	promotion.readSourceStatements({ sourceFolder }, (err, { statementByKey } = {}) => callback(err, err ? [] : [...statementByKey.keys()].sort()));
};
const makeDocument = ({ insideList, namespaces = namespaceByAttributeName }) =>
	`<rdf:RDF ${Object.entries(namespaces).map(([attributeName, iri]) => `${attributeName}="${iri}"`).join(' ')}>${insideList.join('\n')}</rdf:RDF>`;
const readGraph = (changes, callback) =>
	promotion.readGraphStatements({ nodeList, edgeList, ...changes }, (err, result) =>
		callback(err, err ? [] : [...result.statementByKey.keys()].sort(), result && result.rebuiltFileList)
	);

const taskList = new taskListPlus();

// --------------------------------------------------
// BOTH SAY THE SAME, AND SO DOES THE REBUILT FILE

taskList.push((args, next) => {
	readSourceText(makeDocument({ insideList: elementList }), (err, sourceKeyList) => next(err, { ...args, sourceKeyList }));
});

taskList.push((args, next) => {
	const { sourceKeyList } = args;
	const saidOf = (id) => sourceKeyList.filter((statementKey) => statementKey.startsWith(`${terms}${id}|`)).map((statementKey) => statementKey.slice(`${terms}${id}|`.length));
	checkEqual('what the source says of a property', saidOf('P000003'), [
		`dc:identifier|literal|${token}||P000003`,
		'is|rdf:Property',
		'maxLength|literal|||30',
		'rdfs:label|literal|||Has Sex',
		`schema:domainIncludes|resource|${terms}C000001`,
		`schema:domainIncludes|resource|${terms}C000009`,
		`schema:rangeIncludes|resource|${terms}C000002`,
	]);
	checkEqual('a text said twice but for its spaces', saidOf('C000001').filter((text) => text.startsWith('dc:description')), [
		'dc:description|literal|||Flesh & <blood> twice',
	]);
	checkEqual('what is inside', sourceKeyList.filter((statementKey) => statementKey.includes('#inner/')).length, 11);

	readGraph({}, (err, graphKeyList, rebuiltFileList) => {
		checkEqual('the graph says the same', [err, graphKeyList], ['', sourceKeyList]);
		next(err, { ...args, rebuiltFileList });
	});
});

taskList.push((args, next) => {
	const [{ fileName, text }] = args.rebuiltFileList;
	checkEqual('changes in their order', text.match(/<changeVersion>\d+/g), ['<changeVersion>13', '<changeVersion>14']);
	checkEqual('the name of the rebuilt file', fileName, sourceFileName);
	readSourceText(text, (err, rebuiltKeyList) => {
		checkEqual('the rebuilt file says the same', [err, rebuiltKeyList], ['', args.sourceKeyList]);
		next('', args);
	});
});

// --------------------------------------------------
// WHAT THE GRAPH SAYS AND THE SOURCE DOESN'T

const changeNode = (id, changes) => ({
	nodeList: nodeList.map((each) => (each.stableId === longId(id) ? { ...each, propertyByName: { ...each.propertyByName, ...changes } } : each)),
});
const addEdge = (more) => ({ edgeList: [...edgeList, more] });
const inventedCaseList = [
	['an unknown property', changeNode('C000009', { colour: 'red' }), `unread|${terms}C000009|colour|"red"`],
	['an unknown property of a record', changeNode('C000001#restriction/0', { colour: 'red' }), '#restriction/0|colour|"red"'],
	['a changed text', changeNode('C000009', { name: 'Pupils' }), 'C000009|rdfs:label|literal|||Pupils'],
	['a changed record', changeNode('C000001#editHistory/1', { changeVersion: '15' }), 'changeVersion|literal|||15'],
	['a class that is not there', changeNode('P000004', { allDomainIds: 'C9' }), 'P000004|schema:domainIncludes|resource|C9'],
	['an unknown role', { nodeList: [...nodeList, node('z', 'DmeThing', {})] }, `unread|${terms}z|DmeThing`],
	['an edge without a rule', addEdge(edge('C000001', 'HAS_VALUE', 'C000009')), 'unread|HAS_VALUE'],
	["a property's edge from another class", addEdge(edge('C000009', 'HAS_PROPERTY', 'P000003')), 'unread|HAS_PROPERTY'],
	['a property of an edge', addEdge(edge('P000004', 'REFERENCES', 'C000001', { colour: 'red' })), '|colour|"red"'],
	['a class that the root lost', { edgeList: edgeList.slice(1) }, `unread|${terms}C000001|is held by 0 edges`],
	['a property that its class lost', { edgeList: edgeList.filter((_, index) => index !== 3) }, `unread|${terms}P000003|is held by 0 edges`],
	['a word that the root has twice', addEdge(edgeList[7]), 'is held by 2 edges'],
	['a record of no term', { edgeList: edgeList.filter(({ edgeType }) => edgeType !== 'HAS_RESTRICTION') }, 'is a record of 0 terms'],
];
inventedCaseList.forEach(([what, changes, expectedText]) => {
	taskList.push((args, next) => {
		readGraph(changes, (err, graphKeyList) => {
			const inventedText = graphKeyList.filter((statementKey) => !args.sourceKeyList.includes(statementKey)).join('\n');
			checkIncludes(what, err || inventedText, expectedText);
			next('', args);
		});
	});
});

// --------------------------------------------------
// WHAT STOPS IT

const graphFaultCaseList = [
	['an edge to nothing', addEdge(edge('C000001', 'SUBCLASS_OF', 'gone')), 'leads nowhere'],
	['the same edge twice', addEdge(edgeList[2]), 'is there twice'],
];
graphFaultCaseList.forEach(([what, changes, expectedText]) => {
	taskList.push((args, next) => {
		readGraph(changes, (err) => {
			checkIncludes(what, err, expectedText);
			next('', args);
		});
	});
});

taskList.push((args, next) => {
	const namespaces = { ...namespaceByAttributeName, 'xmlns:dc': 'x:other' };
	readSourceText(makeDocument({ insideList: elementList, namespaces }), (err) => {
		checkIncludes('a prefix that means something else', err, 'xmlns:dc is x:other');
		next('', args);
	});
});

taskList.push((args, next) => {
	readSourceText(makeDocument({ insideList: ['<rdfs:Class/>'] }), (err) => {
		checkIncludes('a term without an address', err, 'a rdfs:Class has no address');
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(sourceFolder, { recursive: true });
	finish(err);
});
