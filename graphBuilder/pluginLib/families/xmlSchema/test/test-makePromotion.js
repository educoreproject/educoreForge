'use strict';

// The sample's graph gives back the sample's files. Then one thing at a time is wrong in the graph or the source.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const readText = require('../../../readers/readText');
const addStatement = require('../../../promotion/addStatement');
const makePromotion = require('../makePromotion');
const { commonText, notesText, xmlSchemaProfile, makeSourceFolder, readAndBuild } = require('./notesSample');
const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');

const promotion = makePromotion({ pluginLib: { readText, addStatement, completePromotion: (methods) => methods } })({
	standardFacts: { stableUriPropertyName: 'notesStableId' },
	xmlSchemaProfile,
});

const noteType = 'notes:type/ns.example.org/notes/v1#NoteType';
const shadeSet = 'notes:type/ns.example.org/common/v1#Shade';
const commonFile = 'notes:schemaFile/common.xsd';

// --------------------------------------------------
// THE FORGE'S NODES AND EDGES, AS A BLOCK HAS THEM

const withoutAbsent = (valueByName) =>
	Object.fromEntries(Object.entries(valueByName).filter(([, value]) => value !== undefined && value !== null));

const asGraph = ({ nodeById, edgeList }) => {
	const graphNodeList = [...nodeById].map(([stableId, made]) => {
		const { parentId, path } = made.structural || { parentId: made.optionSetStableId, path: made.path };
		const { name, description, carriedProperties } = made;
		return {
			stableId,
			role: made.role || 'DmeOptionValue',
			propertyByName: withoutAbsent({ name, description, parentId, path, notesStableId: stableId, ...carriedProperties }),
		};
	});
	const valueEdgeList = graphNodeList
		.filter(({ role }) => role === 'DmeOptionValue')
		.map(({ stableId, propertyByName }) => ({ edgeType: 'HAS_VALUE', fromStableId: propertyByName.parentId, toStableId: stableId }));
	return {
		nodeList: [
			{ stableId: 'notes:root', role: 'DmeStandardRoot', propertyByName: {} },
			{ stableId: 'notes:text', role: 'DmeEmbedText', propertyByName: { text: 'Shade' } },
			...graphNodeList,
		],
		edgeList: [
			{ edgeType: 'EMBEDS_TEXT_OF', fromStableId: 'notes:text', toStableId: shadeSet, propertyByName: {} },
			...[...edgeList, ...valueEdgeList].map(({ edgeType, fromStableId, toStableId, edgeProperties }) => ({
				edgeType,
				fromStableId,
				toStableId,
				propertyByName: { ...edgeProperties, provenanceTier: 'structural' },
			})),
		],
	};
};

// { err, lostList, inventedList }
const compare = ({ changeGraph = () => {}, textByPath }, callback) => {
	readAndBuild({}, (buildError, built) => {
		const graph = asGraph(built);
		changeGraph({
			graph,
			propertiesOf: (stableId) => graph.nodeList.find((node) => node.stableId === stableId).propertyByName,
		});
		const { sourcePath, remove } = makeSourceFolder({ textByPath });
		promotion.readSourceStatements({ sourceFolder: sourcePath }, (sourceError, source) => {
			remove();
			promotion.readGraphStatements(graph, (graphError, read) => {
				const err = buildError || sourceError || graphError;
				const sourceMap = source?.statementByKey || new Map();
				callback({
					err,
					lostList: [...sourceMap.keys()].filter((key) => !read?.statementByKey.has(key) && !sourceMap.get(key).omittedKind),
					inventedList: [...(read?.statementByKey || new Map()).keys()].filter((key) => !sourceMap.has(key)),
					omittedList: [...sourceMap.keys()].filter((key) => sourceMap.get(key).omittedKind),
				});
			});
		});
	});
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	compare({}, ({ err, ...lists }) => {
		checkEqual('the sample comes back whole', [err, lists], ['', { lostList: [], inventedList: [], omittedList: ['file|service.wsdl'] }]);
		next('', args);
	});
});

// --------------------------------------------------
// ONE THING WRONG AT A TIME

const checkStatements = (what, request, expected) =>
	taskList.push((args, next) => {
		compare(request, ({ err, lostList, inventedList }) => {
			checkEqual(what, { err, lostList, inventedList }, { err: '', lostList: [], inventedList: [], ...expected });
			next('', args);
		});
	});
const checkFault = (what, changeGraph, part) =>
	taskList.push((args, next) => {
		compare({ changeGraph }, ({ err }) => {
			checkIncludes(what, err, part);
			next('', args);
		});
	});

const shadeField = '/schema/complexType[1]/sequence[1]/element[1]';
checkStatements(
	'an attribute changed in the source',
	{ textByPath: { 'notes/notes.xsd': notesText.replace('minOccurs="0"', 'minOccurs="1"') } },
	{
		lostList: [`attribute|notes/notes.xsd|${shadeField}|minOccurs|1`],
		inventedList: [`attribute|notes/notes.xsd|${shadeField}|minOccurs|0`],
	},
);
checkStatements(
	'a comment changed in the source',
	{ textByPath: { 'notes/notes.xsd': notesText.replace(' in order ', ' by age ') } },
	{
		lostList: ['comment|notes/notes.xsd|/schema/complexType[1]/sequence[1]|0|0|" by age "'],
		inventedList: ['comment|notes/notes.xsd|/schema/complexType[1]/sequence[1]|0|0|" in order "'],
	},
);
checkStatements(
	'a comment after the schema, changed in the source',
	{ textByPath: { 'common.xsd': commonText.replace(' after ', ' late ') } },
	{
		lostList: ['comment|common.xsd|/|0|epilog|" late "'],
		inventedList: ['comment|common.xsd|/|0|epilog|" after "'],
	},
);
checkStatements(
	'a text changed in the source',
	{ textByPath: { 'common.xsd': commonText.replace('How dark', 'How very dark') } },
	{
		lostList: ['text|common.xsd|/schema/simpleType[1]/annotation[1]/documentation[1]|"How very dark it is."'],
		inventedList: ['text|common.xsd|/schema/simpleType[1]/annotation[1]/documentation[1]|"How dark it is."'],
	},
);
checkStatements(
	'text outside a documentation tag',
	{ textByPath: { 'notes/notes.xsd': notesText.replace('<xsd:sequence>', '<xsd:sequence>stray') } },
	{ lostList: ['strayText|notes/notes.xsd|/schema/complexType[1]/sequence[1]|"stray"'] },
);
checkStatements(
	'a property that no rule reads',
	{ changeGraph: ({ propertiesOf }) => Object.assign(propertiesOf(noteType), { colour: 'red' }) },
	{ inventedList: [`unread|${noteType}|colour|"red"`] },
);
checkStatements(
	'an edge that no name explains',
	{
		changeGraph: ({ graph }) =>
			graph.edgeList.push({ edgeType: 'REFERENCES', fromStableId: noteType, toStableId: shadeSet, propertyByName: {} }),
	},
	{ inventedList: [`unread|REFERENCES|${noteType}|${shadeSet}`] },
);

const setProperty = (stableId, propertyName, value) => ({ propertiesOf }) => {
	propertiesOf(stableId)[propertyName] = value;
};
const dropEdge = (isDropped) => ({ graph }) => {
	graph.edgeList = graph.edgeList.filter((edge) => !isDropped(edge));
};

checkFault('a description', setProperty(noteType, 'description', 'other'), `${noteType}: its description is "other"`);
checkFault('a context', setProperty(`${noteType}/el/Shade`, 'contextText', 'other'), 'its contextText is "other"');
checkFault('the codes', setProperty(`${noteType}/el/Shade`, 'optionValueNameList', '["light"]'), 'its optionValueNameList is');
checkFault("the owner's text", setProperty(`${noteType}/el/Shade`, 'owningTypeDescription', 'x'), 'its owningTypeDescription is');
checkFault("a reference's name", setProperty(`${noteType}/elRef/Note`, 'name', 'x'), 'its name is "x" and not "Note"');
checkFault('a field text on a type', setProperty(noteType, 'contextText', 'x'), `${noteType}: its contextText is "x"`);
checkFault('a construct nobody knows', setProperty(noteType, 'xsdConstruct', 'x'), "doesn't say which construct");
checkFault('another parent', setProperty(`${noteType}/el/Shade`, 'parentId', shadeSet), 'one edge has to hold it');
checkFault('no edge to hold it', dropEdge(({ toStableId }) => toStableId === `${noteType}/el/Body`), 'one edge has to hold it');
checkFault('two edges to hold it', ({ graph }) => {
	graph.edgeList.push({ edgeType: 'HAS_PROPERTY', fromStableId: shadeSet, toStableId: `${noteType}/el/Body`, propertyByName: {} });
}, 'one edge has to hold it');
checkFault('held by an edge of another type', ({ graph }) => {
	graph.edgeList.find(({ toStableId }) => toStableId === `${noteType}/el/Body`).edgeType = 'HAS_VALUE';
}, 'one edge has to hold it, HAS_PROPERTY from');
checkFault('a reference twice', ({ graph }) => {
	graph.edgeList.push(graph.edgeList.find(({ edgeType }) => edgeType === 'SUBCLASS_OF'));
}, 'is there more than once');
checkFault('held by the root, where a type has to hold it', ({ graph, propertiesOf }) => {
	propertiesOf(`${noteType}/el/Body`).parentId = 'notes:root';
	graph.edgeList.find(({ toStableId }) => toStableId === `${noteType}/el/Body`).fromStableId = 'notes:root';
}, 'one edge has to hold it');
checkFault('held by another type of the same file', ({ graph, propertiesOf }) => {
	const otherType = 'notes:type/ns.example.org/notes/v1#LetterType';
	propertiesOf(`${noteType}/el/Body`).parentId = otherType;
	graph.edgeList.find(({ toStableId }) => toStableId === `${noteType}/el/Body`).fromStableId = otherType;
}, 'one edge has to hold it');
checkFault('a reference without its edge', dropEdge(({ edgeType }) => edgeType === 'SUBCLASS_OF'), 'the edge SUBCLASS_OF');
checkFault('a file without its node', ({ graph }) => {
	graph.nodeList = graph.nodeList.filter(({ stableId }) => stableId !== commonFile);
	graph.edgeList = graph.edgeList.filter(({ fromStableId, toStableId }) => ![fromStableId, toStableId].includes(commonFile));
}, 'stands in common.xsd, which has no node');
checkFault('an edge that leads nowhere', ({ graph }) => {
	graph.nodeList = graph.nodeList.filter(({ stableId }) => stableId !== commonFile);
}, 'leads nowhere');
checkFault('two roots', ({ graph }) => {
	graph.nodeList.push({ stableId: 'other:root', role: 'DmeStandardRoot', propertyByName: {} });
}, '2 roots');
checkFault('a place twice', ({ graph }) => {
	const field = graph.nodeList.find(({ stableId }) => stableId === `${noteType}/el/Body`);
	graph.nodeList.push({ ...field, stableId: 'copy' });
}, 'is there twice');

taskList.push((args, next) => {
	compare({ textByPath: { 'common.xsd': '<a>' } }, ({ err }) => {
		checkIncludes('a source that is no XML', err, 'the source has 1 faults\ncommon.xsd line 1');
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, () => finish());
