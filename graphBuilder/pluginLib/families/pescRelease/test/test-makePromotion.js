'use strict';

// The sample's graph gives back the sample's files. Then one thing at a time is wrong in the graph or
// in the source.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const addStatement = require('../../../promotion/addStatement');
const readText = require('../../../readers/readText');
const makePromotion = require('../makePromotion');
const { libraryNamespace, messageFile, libraryFileWith, buildWith } = require('./noteSample');
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../../test/testKit');

const promotion = makePromotion({ pluginLib: { readText, addStatement, completePromotion: (methods) => methods } })({
	standardFacts: { stableUriPropertyName: 'noteStableId' },
	releaseProfile: { labelPrefix: 'Note' },
});

// what the sample itself lacks
const libraryFile = libraryFileWith({
	beforeText: '<!-- before all -->',
	extraText: `<xs:annotation><xs:documentation>The paper's own types.</xs:documentation></xs:annotation>
		<xs:simpleType name="PaperType"><xs:restriction base="xs:string">
			<xs:annotation><xs:documentation>R&amp;D paper.</xs:documentation></xs:annotation>
			<xs:enumeration value="a&amp;&quot;b&#10;c"/><xs:enumeration value="plain"/>
		</xs:restriction></xs:simpleType>
		<!-- before the sheet -->
		<xs:complexType name="SheetType"><xs:complexContent><xs:extension base="LetterType"><xs:sequence minOccurs="0">
			<!-- the front --><xs:element name="Front" type="PaperType"/>
			<xs:element name="Back" type="PaperType" minOccurs="0"/>
			<xs:any namespace="##other" processContents="lax"/>
		</xs:sequence></xs:extension></xs:complexContent></xs:complexType>
		<!-- at the end -->`,
	afterText: '<!-- after all -->',
});
const person = `note:type/${libraryNamespace}#PersonType`;
const stateElement = `${person}/el/1:StateCode`;
const shadeElement = `${person}/el/2:Shade`;
const stateCodeList = `note:codeList/${libraryNamespace}#StateCodeType`;
const shortType = `note:dataType/${libraryNamespace}#ShortType`;
const dateGroup = `note:group/${libraryNamespace}#DateGroup`;
const letterType = `note:type/${libraryNamespace}#LetterType`;
const libraryNode = `note:file/${libraryNamespace}`;

// --------------------------------------------------
// THE FORGE'S NODES AND EDGES, AS A BLOCK HAS THEM

const makeGraph = () => {
	const { nodeById, edgeList } = buildWith({ donorSchemaFileList: [], libraryFile });
	const nodeList = [...nodeById.values()].map(
		({ stableId, role, perStandardLabel, name, description, structural, carriedProperties }) => ({
			stableId,
			role,
			labels: ['StandardBase', perStandardLabel],
			propertyByName: JSON.parse(
				JSON.stringify({ name, description, ...structural, noteStableId: stableId, ...carriedProperties }),
			),
		}),
	);
	// only one element uses this code list, and then the tool puts it below that element
	nodeList.find(({ stableId }) => stableId === stateCodeList).propertyByName.parentId = stateElement;
	return {
		nodeList: [
			{ stableId: 'note:root', role: 'DmeStandardRoot', labels: ['NoteRoot'], propertyByName: {} },
			{ stableId: 'note:text', role: 'DmeEmbedText', labels: ['NoteEmbedText'], propertyByName: {} },
			// in another order than they were made
			...nodeList.reverse(),
		],
		edgeList: [
			{ edgeType: 'EMBEDS_TEXT_OF', fromStableId: 'note:text', toStableId: person, propertyByName: {} },
			...edgeList.map(({ edgeType, fromStableId, toStableId, edgeProperties }) => ({
				edgeType,
				fromStableId,
				toStableId,
				propertyByName: { ...edgeProperties, provenanceTier: 'structural' },
			})),
		],
	};
};

// --------------------------------------------------
// BOTH SIDES

const compare = ({ changeGraph = () => {}, changeLibrary = (text) => text }, callback) => {
	const sourceFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'pescRelease-'));
	fs.writeFileSync(path.join(sourceFolder, 'Note.xsd'), messageFile.xmlText);
	fs.writeFileSync(path.join(sourceFolder, 'Main.xsd'), changeLibrary(libraryFile.xmlText));
	fs.writeFileSync(path.join(sourceFolder, 'readMe.txt'), 'not a schema');

	const graph = makeGraph();
	changeGraph({ graph, propertiesOf: (id) => graph.nodeList.find(({ stableId }) => stableId === id).propertyByName });

	promotion.readSourceStatements({ sourceFolder }, (sourceError, source) => {
		fs.rmSync(sourceFolder, { recursive: true });
		promotion.readGraphStatements(graph, (graphError, read) => {
			const sourceMap = source?.statementByKey || new Map();
			const graphMap = read?.statementByKey || new Map();
			const differs = (map) => ([statementKey, { valueText, omittedKind }]) =>
				!omittedKind && (!map.has(statementKey) || map.get(statementKey).valueText !== valueText);
			callback({
				err: sourceError || graphError,
				lostList: [...sourceMap].filter(differs(graphMap)).map(([statementKey]) => statementKey),
				inventedList: [...graphMap].filter(differs(sourceMap)).map(([statementKey]) => statementKey),
				omittedKindList: [...new Set([...sourceMap.values()].map(({ omittedKind }) => omittedKind))],
				graphMap,
				rebuiltFileList: read?.rebuiltFileList,
			});
		});
	});
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	compare({}, ({ err, lostList, inventedList, omittedKindList, graphMap, rebuiltFileList }) => {
		checkEqual('the sample comes back whole', [err, lostList, inventedList], ['', [], []]);
		checkEqual('white space is left out', omittedKindList.filter((omittedKind) => omittedKind), ['whitespace']);
		checkTrue('the graph leaves nothing out', [...graphMap.values()].every(({ omittedKind }) => !omittedKind));
		checkEqual('the files', rebuiltFileList.map(({ fileName }) => fileName).sort(), ['Main.xsd', 'Note.xsd']);
		checkIncludes('a file binds what it uses', rebuiltFileList.find(({ fileName }) => fileName === 'Note.xsd').text, '="urn:v"');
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
const checkChangedValue = (what, request, statementKey) =>
	checkStatements(what, request, { lostList: [statementKey], inventedList: [statementKey] });
const checkFault = (what, changeGraph, part) =>
	taskList.push((args, next) => {
		compare({ changeGraph }, ({ err }) => {
			checkIncludes(what, err, part);
			next('', args);
		});
	});
const setProperty = (stableId, propertyName, value) => ({ propertiesOf }) => {
	propertiesOf(stableId)[propertyName] = value;
};
const dropEdge = (isDropped) => ({ graph }) => {
	graph.edgeList = graph.edgeList.filter((edge) => !isDropped(edge));
};

checkChangedValue(
	'a text changed in the source',
	{ changeLibrary: (text) => text.replace('The states.', 'All states.') },
	'Main.xsd|schema[1]/simpleType:StateCodeType/annotation[1]/documentation[1]',
);
checkChangedValue(
	'a facet changed in the graph',
	{ changeGraph: setProperty(shortType, 'facets', '{"maxLength":"3"}') },
	'Main.xsd|schema[1]/simpleType:ShortType/restriction[1]/maxLength[1]',
);
checkChangedValue(
	'another type',
	{
		changeGraph: ({ graph, propertiesOf }) => {
			propertiesOf(`${dateGroup}/el/1:Day`).typeQName = `${libraryNamespace}#ShortType`;
			graph.edgeList.push({
				edgeType: 'REFERENCES_TYPE',
				fromStableId: `${dateGroup}/el/1:Day`,
				toStableId: shortType,
				propertyByName: {},
			});
		},
	},
	'Main.xsd|schema[1]/group:DateGroup/sequence[1]/1:element',
);
checkChangedValue(
	'two definitions that changed places',
	{
		changeGraph: ({ propertiesOf }) => {
			const [stateProperties, shortProperties] = [propertiesOf(stateCodeList), propertiesOf(shortType)];
			[stateProperties.documentPosition, shortProperties.documentPosition] = [
				shortProperties.documentPosition,
				stateProperties.documentPosition,
			];
		},
	},
	'Main.xsd|order',
);
checkStatements(
	'a property that no rule reads',
	{ changeGraph: setProperty(person, 'colour', 'red') },
	{ inventedList: [`unread|${person}|colour|"red"`] },
);
checkStatements(
	'a property of another kind of node',
	{ changeGraph: setProperty(person, 'useAsWritten', 'required') },
	{ inventedList: [`unread|${person}|useAsWritten|"required"`] },
);
checkStatements(
	'a node of no known kind',
	{ changeGraph: ({ graph }) => graph.nodeList.push({ stableId: 'note:x', role: 'DmeSupport', labels: [], propertyByName: {} }) },
	{ inventedList: ['unread|note:x'] },
);
checkStatements(
	'an element that no content model has',
	{
		changeGraph: ({ graph }) => {
			const propertyByName = { name: 'Extra', parentId: person, sequencePosition: 3 };
			const labels = ['NoteElement'];
			graph.nodeList.push({ stableId: `${person}/el/3:Extra`, role: 'DmeProperty', labels, propertyByName });
			graph.edgeList.push({
				edgeType: 'HAS_PROPERTY',
				fromStableId: person,
				toStableId: `${person}/el/3:Extra`,
				propertyByName: {},
			});
		},
	},
	{ inventedList: [`unread|${person}/el/3:Extra`] },
);
checkStatements(
	'an edge that no name explains',
	{
		changeGraph: ({ graph }) =>
			graph.edgeList.push({ edgeType: 'REFERENCES', fromStableId: person, toStableId: dateGroup, propertyByName: {} }),
	},
	{ inventedList: [`unread|REFERENCES|${person}|${dateGroup}|{}`] },
);
checkStatements(
	'an edge that says more',
	{
		changeGraph: ({ graph }) => {
			graph.edgeList.find(({ edgeType }) => edgeType === 'HAS_CLASS').propertyByName.colour = 'red';
		},
	},
	{ inventedList: ['unread|HAS_CLASS|note:root|' + person + '|{"colour":"red"}'] },
);

checkFault('a description', setProperty(stateCodeList, 'description', 'other'), `${stateCodeList}: its description is "other"`);
checkFault('a code and its name', setProperty(`${stateCodeList}/code/1:KS`, 'name', 'x'), 'its name is "x" and not "KS"');
checkFault('the number of codes', setProperty(stateCodeList, 'codeCount', 4), 'its codeCount is 4 and not 1');
checkFault("a definition's namespace", setProperty(shortType, 'targetNamespace', 'x'), 'its targetNamespace is "x"');
// its ten definitions, and the file itself
checkFault("a file's namespace", setProperty(libraryNode, 'targetNamespace', 'x'), 'the graph has 11 faults');
checkFault("a file's text", setProperty(libraryNode, 'fileDocumentation', 'x'), 'its fileDocumentation is "x"');
checkFault('a type that the graph lacks', setProperty(stateElement, 'typeQName', 'urn:x#T'), 'the graph has no urn:x#T');
checkFault('a content model with an element too many', setProperty(person, 'contentModelShape', '{"compositor":"choice","particles":[{"element":9}]}'), `${person} has no element 9`);
checkFault('another parent', setProperty(shortType, 'parentId', person), `${shortType}: its parent has to be note:root`);
checkFault('the parent of a code list with one user', setProperty(stateCodeList, 'parentId', 'note:root'), `its parent has to be ${stateElement}`);
checkFault(
	'a derivation of another kind',
	({ graph }) => {
		graph.edgeList.find(({ edgeType }) => edgeType === 'SUBCLASS_OF').propertyByName.derivationVariety = 'extension';
	},
	'the edge SUBCLASS_OF|',
);
['HAS_INSTANCE', 'HAS_CHILD', 'HAS_VALUE', 'HAS_PROPERTY', 'HAS_OPTION_SET', 'REFERENCES_TYPE', 'HAS_DEFINITION', 'HAS_SUPPORT'].forEach(
	(droppedEdgeType) =>
		checkFault(`no ${droppedEdgeType}`, dropEdge(({ edgeType }) => edgeType === droppedEdgeType), `the edge ${droppedEdgeType}|`),
);
checkFault(
	'an element that stands for another, without its edge',
	dropEdge(({ toStableId, edgeType }) => edgeType === 'REFERENCES' && toStableId.endsWith('#Letter')),
	'the edge REFERENCES|',
);
checkFault(
	'a group without its edge',
	dropEdge(({ toStableId, edgeType }) => edgeType === 'REFERENCES' && toStableId === dateGroup),
	`${letterType}: one group has to be its DateGroup. It refers to 0`,
);
checkFault(
	'two groups of one name',
	({ graph }) => {
		const otherGroup = graph.nodeList.find(({ stableId }) => stableId === dateGroup);
		const propertyByName = { ...otherGroup.propertyByName, targetNamespace: 'urn:x' };
		graph.nodeList.push({ ...otherGroup, stableId: 'note:otherGroup', propertyByName });
		graph.edgeList.push({ edgeType: 'REFERENCES', fromStableId: letterType, toStableId: 'note:otherGroup', propertyByName: {} });
	},
	`${letterType}: one group has to be its DateGroup. It refers to 2`,
);
checkFault('an edge that leads nowhere', ({ graph }) => {
	graph.nodeList = graph.nodeList.filter(({ stableId }) => stableId !== shadeElement);
}, 'leads nowhere');
checkFault('an edge twice', ({ graph }) => {
	graph.edgeList.push(graph.edgeList.find(({ edgeType }) => edgeType === 'HAS_PROPERTY'));
}, 'is there more than once');
checkFault('two roots', ({ graph }) => {
	graph.nodeList.push({ stableId: 'other:root', role: 'DmeStandardRoot', labels: [], propertyByName: {} });
}, 'it has 2 roots');

taskList.push((args, next) => {
	compare({ changeLibrary: () => '<a>' }, ({ err }) => {
		checkIncludes('a source that is no XML', err, 'the source has 1 faults\nMain.xsd line 1');
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, () => finish());
