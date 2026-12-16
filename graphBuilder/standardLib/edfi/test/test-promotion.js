'use strict';

// A few small files and the graph of them, all typed by hand.

const { listGraphStatements } = require('../lib/promotion/listGraphStatements');
const { readDescriptorText } = require('../lib/promotion/readDescriptorText');
const { readModelText } = require('../lib/promotion/readModelText');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const fileName = 'box.metaed';
const showOne = ({ statementKey, statement: { valueText } }) =>
	valueText === undefined ? statementKey : `${statementKey} = ${valueText}`;
const readModel = (text) => readModelText({ text, fileName }).statementList.map(showOne);
const faultOf = (text) => readModelText({ text, fileName }).fault;

// --------------------------------------------------
// ONE GRAPH FOR ALL

const makeNode = (stableId, role, propertyByName) => ({
	...{ stableId, role },
	propertyByName: { path: stableId, crossRefs: '[]', ...propertyByName },
});
const makeConstruct = (constructType, name, others) =>
	makeNode(`edfi:${constructType}/${name}`, constructType === 'domain' ? 'DmeSupport' : 'DmeClass', { constructType, name, ...others });
const makeEdge = (fromStableId, edgeType, toStableId, propertyByName) => ({
	...{ fromStableId, edgeType, toStableId },
	propertyByName: { provenanceTier: 'structural', ...propertyByName },
});
const rootNode = { stableId: 'root', role: 'DmeStandardRoot', propertyByName: {} };
const readGraph = ({ nodeList, edgeList = [] }) =>
	listGraphStatements({ nodeList: [rootNode, ...nodeList], edgeList, stableUriPropertyName: 'uri' }).map(showOne);

// --------------------------------------------------
// AN ENTITY AND ITS PROPERTIES

const entityText = `
Domain Entity Box based on EdFi.Thing [12-3] // what holds things
	documentation "It holds ""things"".
		Many."
	shared string Colour named Paint [4]
		documentation "Its colour"
		is optional collection
		role name Outer shorten to Out
		merge Lid.Colour with Box.Colour
	decimal Weight
		documentation "Heavy?"
		renames identity property Mass
		total digits 5
		min value -1.5
	domain entity EdFi.Lid
		documentation "Its lid"
		is required
		is queryable field
`;
const entityStatementList = [
	'domainEntitySubclass/Box|declaredAs = domainEntitySubclass',
	'domainEntitySubclass/Box|basedOn = EdFi.Thing',
	'domainEntitySubclass/Box|metaEdId = 12-3',
	'domainEntitySubclass/Box|documentation = It holds "things". Many.',
	'domainEntitySubclass/Box|partOf|the model',
	'domainEntitySubclass/Box|leadsTo|domainEntity Thing',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|propertyType = sharedString',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|sharedType = Colour',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|metaEdId = 4',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|documentation = Its colour',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|annotation = optionalCollection',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|roleName = Outer',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|shortenTo = Out',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|merge|Lid.Colour with Box.Colour',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|partOf|domainEntitySubclass/Box',
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|leadsTo|sharedString Colour',
	'domainEntitySubclass/Box/property/Weight|propertyType = decimal',
	'domainEntitySubclass/Box/property/Weight|documentation = Heavy?',
	'domainEntitySubclass/Box/property/Weight|annotation = identityRename',
	'domainEntitySubclass/Box/property/Weight|renamesIdentityProperty = Mass',
	'domainEntitySubclass/Box/property/Weight|totalDigits = 5',
	'domainEntitySubclass/Box/property/Weight|minValueDecimal = -1.5',
	'domainEntitySubclass/Box/property/Weight|partOf|domainEntitySubclass/Box',
	'domainEntitySubclass/Box/property/Lid|propertyType = domainEntity',
	'domainEntitySubclass/Box/property/Lid|propertyNamespace = EdFi',
	'domainEntitySubclass/Box/property/Lid|documentation = Its lid',
	'domainEntitySubclass/Box/property/Lid|annotation = required',
	'domainEntitySubclass/Box/property/Lid|queryableField = true',
	'domainEntitySubclass/Box/property/Lid|partOf|domainEntitySubclass/Box',
	'domainEntitySubclass/Box/property/Lid|leadsTo|domainEntity Lid',
];
checkEqual('what a file says of an entity', readModel(entityText), entityStatementList);

const owner = { owningConstructType: 'domainEntitySubclass', owningConstructName: 'Box' };
const boxNode = makeConstruct('domainEntitySubclass', 'Box', {
	...{ baseName: 'Thing', baseNamespace: 'EdFi', metaEdId: '12-3' },
	description: 'It holds "things".\n\t\tMany.',
});
const paintNode = makeNode('p:paint', 'DmeProperty', {
	...{ ...owner, name: 'OuterPaint', propertyType: 'sharedString', sharedTypeName: 'Colour', sharedPropertyName: 'Paint' },
	...{ metaEdId: '4', description: 'Its colour', annotationKind: 'optionalCollection', roleNameName: 'Outer' },
	...{ shortenToName: 'Out', mergeDirectives: '[{"sourcePropertyPath":"Lid.Colour","targetPropertyPath":"Box.Colour"}]' },
});
const entityNodeList = [
	boxNode,
	paintNode,
	makeNode('p:weight', 'DmeProperty', {
		...{ ...owner, name: 'Weight', propertyType: 'decimal', description: 'Heavy?', annotationKind: 'identityRename' },
		...{ renamesIdentityPropertyName: 'Mass', totalDigits: 5, minValueDecimal: '-1.5' },
	}),
	makeNode('p:lid', 'DmeProperty', {
		...{ ...owner, name: 'Lid', propertyType: 'domainEntity', propertyNamespace: 'EdFi', description: 'Its lid' },
		...{ annotationKind: 'required', isQueryableField: true },
	}),
];
const boxId = boxNode.stableId;
const namedNodeList = [
	makeConstruct('abstractEntity', 'Thing'),
	makeConstruct('domainEntity', 'Lid'),
	{ ...makeConstruct('sharedString', 'Colour'), role: 'DmeSupport' },
];
const entityEdgeList = [
	makeEdge('root', 'HAS_CLASS', boxId),
	makeEdge(boxId, 'SUBCLASS_OF', 'edfi:abstractEntity/Thing'),
	makeEdge(boxId, 'HAS_PROPERTY', 'p:paint'),
	makeEdge('p:paint', 'REFERENCES_TYPE', 'edfi:sharedString/Colour'),
	makeEdge(boxId, 'HAS_PROPERTY', 'p:weight'),
	makeEdge(boxId, 'HAS_PROPERTY', 'p:lid'),
	makeEdge('p:lid', 'REFERENCES', 'edfi:domainEntity/Lid'),
];
const readEntity = (edgeList) =>
	readGraph({ nodeList: [...entityNodeList, ...namedNodeList], edgeList }).filter((statementText) => statementText.startsWith('domainEntitySubclass/'));
checkEqual('the graph says the same', readEntity(entityEdgeList).sort(), [...entityStatementList].sort());

// --------------------------------------------------
// EDGES THAT LEAD TO THE WRONG PLACE

// The same edges, but the one that matters begins or ends elsewhere. It gives what is new then.
const changeEdge = (wantedType, wantedEnd, changes) =>
	readEntity(
		entityEdgeList.map((edge) => (edge.edgeType === wantedType && edge.toStableId === wantedEnd ? { ...edge, ...changes } : edge)),
	).filter((statementText) => !entityStatementList.includes(statementText));
checkEqual('a property of another entity', changeEdge('HAS_PROPERTY', 'p:weight', { fromStableId: 'edfi:domainEntity/Lid' }), [
	'domainEntitySubclass/Box/property/Weight|partOf|domainEntity/Lid',
]);
checkEqual('an entity in an entity', changeEdge('HAS_CLASS', boxId, { fromStableId: 'edfi:domainEntity/Lid' }), [
	'domainEntitySubclass/Box|partOf|domainEntity/Lid',
]);
checkEqual('a subclass of another', changeEdge('SUBCLASS_OF', 'edfi:abstractEntity/Thing', { toStableId: 'edfi:domainEntity/Lid' }), [
	'domainEntitySubclass/Box|leadsTo|domainEntity Lid',
]);
checkEqual('a type of another kind', changeEdge('REFERENCES_TYPE', 'edfi:sharedString/Colour', { toStableId: 'edfi:domainEntity/Lid' }), [
	'domainEntitySubclass/Box/property/Paint/roleName/Outer|leadsTo|domainEntity Lid',
]);

// --------------------------------------------------
// OTHER CONSTRUCTS

checkEqual('an association joins two entities', readModel('Association A\n domain entity B\n documentation "b"\n domain entity C is required'), [
	'association/A|declaredAs = association',
	'association/A|partOf|the model',
	'association/A/property/B|propertyType = definingDomainEntity',
	'association/A/property/B|documentation = b',
	'association/A/property/B|partOf|association/A',
	'association/A/property/B|leadsTo|domainEntity B',
	'association/A/property/C|propertyType = domainEntity',
	'association/A/property/C|annotation = required',
	'association/A/property/C|partOf|association/A',
	'association/A/property/C|leadsTo|domainEntity C',
]);

const domainText = 'Domain Boxes\n domain entity EdFi.Box [7]\n association BoxLid\n footer documentation "The end"';
const domainStatementList = [
	'domain/Boxes|declaredAs = domain',
	'domain/Boxes|member|Box',
	'domain/Boxes|member|Box|memberNamespace = EdFi',
	'domain/Boxes|member|Box|metaEdId = 7',
	'domain/Boxes|member|BoxLid',
	'domain/Boxes|footerDocumentation = The end',
	'domain/Boxes|partOf|the model',
];
checkEqual('a domain lists its members', readModel(domainText), domainStatementList);
const memberNodeList = [makeConstruct('domainEntity', 'Box'), makeConstruct('association', 'BoxLid')];
const domainNode = makeConstruct('domain', 'Boxes', { footerDocumentationText: 'The end' });
const memberEdgeList = [
	makeEdge('root', 'HAS_SUPPORT', 'edfi:domain/Boxes'),
	makeEdge('edfi:domain/Boxes', 'REFERENCES', 'edfi:domainEntity/Box', { itemMetaEdId: '7', itemNamespaceQualifier: 'EdFi' }),
	makeEdge('edfi:domain/Boxes', 'REFERENCES', 'edfi:association/BoxLid'),
];
const ofDomain = (statementText) => statementText.startsWith('domain/');
checkEqual(
	'and so does the graph',
	readGraph({ nodeList: [domainNode, ...memberNodeList], edgeList: memberEdgeList }).filter(ofDomain).sort(),
	[...domainStatementList].sort(),
);
const smallBoxesNode = { ...makeConstruct('subdomain', 'SmallBoxes', { parentDomainName: 'Boxes' }), role: 'DmeSupport' };
checkEqual(
	'a subdomain leads to its domain, and is no member of it',
	readGraph({
		nodeList: [domainNode, smallBoxesNode],
		edgeList: [makeEdge(smallBoxesNode.stableId, 'REFERENCES', domainNode.stableId)],
	}).filter((statementText) => statementText.startsWith('subdomain/')),
	['subdomain/SmallBoxes|declaredAs = subdomain', 'subdomain/SmallBoxes|subdomainOf = Boxes', 'subdomain/SmallBoxes|leadsTo|domain Boxes'],
);
checkEqual('an interchange names the kind', readModel('Interchange EdFi.I additions\n domain entity identity Box'), [
	'interchangeExtension/I|declaredAs = interchangeExtension',
	'interchangeExtension/I|constructNamespace = EdFi',
	'interchangeExtension/I|extends = EdFi.I',
	'interchangeExtension/I|member|Box',
	'interchangeExtension/I|member|Box|componentKind = identityTemplate',
	'interchangeExtension/I|partOf|the model',
	'interchangeExtension/I|leadsTo|interchange I',
]);

// --------------------------------------------------
// OPTIONS

const itemStatementList = [
	'enumeration/Size|declaredAs = enumeration',
	'enumeration/Size|partOf|the model',
	'enumeration/Size/value/Big|itemOf = Size',
	'enumeration/Size/value/Big|itemText = Big ',
	'enumeration/Size/value/Big|itemOrigin = enumerationItem',
	'enumeration/Size/value/Big|metaEdId = 9',
	'enumeration/Size/value/Big|partOf|enumeration/Size',
];
checkEqual('an item keeps its space', readModel('Enumeration Size\n item "Big " [9]'), itemStatementList);
const sizeNode = makeConstruct('enumeration', 'Size');
const bigNode = makeNode('v:big', 'DmeOptionValue', {
	...{ parentId: sizeNode.stableId, name: 'Big ', valueOrigin: 'enumerationItem', metaEdId: '9' },
});
const sizeEdgeList = [makeEdge('root', 'HAS_OPTION_SET', sizeNode.stableId), makeEdge(sizeNode.stableId, 'HAS_VALUE', 'v:big')];
checkEqual('in the graph too', readGraph({ nodeList: [sizeNode, bigNode], edgeList: sizeEdgeList }).sort(), [...itemStatementList].sort());

const xmlText = `<InterchangeDescriptors xmlns="x"><MoodDescriptor>
	<CodeValue>Good</CodeValue><Description>Not
	bad</Description><Smell>none</Smell></MoodDescriptor></InterchangeDescriptors>`;
const moodNode = makeConstruct('descriptor', 'Mood');
const goodNode = makeNode('v:good', 'DmeOptionValue', {
	...{ parentId: moodNode.stableId, name: 'Good', valueOrigin: 'descriptorCodeValueXml', description: 'Not bad' },
});
readDescriptorText({ text: xmlText, fileName: 'mood.xml' }, (err, { statementList }) => {
	const ownerStatement = 'descriptor/Mood/value/Good|partOf|descriptor/Mood';
	const codeStatementList = ['descriptor/Mood/value/Good|codeValue = Good', 'descriptor/Mood/value/Good|valueDescription = Not bad'];
	checkEqual('a record, with a field nobody knows', statementList.map(showOne), [
		ownerStatement,
		...codeStatementList,
		'descriptor/Mood/value/Good|Smell = none',
	]);
	checkEqual('the value in the graph', readGraph({ nodeList: [moodNode, goodNode], edgeList: [makeEdge(moodNode.stableId, 'HAS_VALUE', 'v:good')] }), [
		'descriptor/Mood|declaredAs = descriptor',
		...codeStatementList,
		ownerStatement,
	]);
});

// --------------------------------------------------
// WHAT THE SOURCE DOESN'T SAY

const unreadIn = (graph) => readGraph(graph).filter((statementText) => statementText.startsWith('unread|'));
const withProperty = (node, propertyByName) => ({ ...node, propertyByName: { ...node.propertyByName, ...propertyByName } });
checkEqual('a value of another standard', unreadIn({ nodeList: [sizeNode, withProperty(bigNode, { cedsOptionCode: '12' })] }), [
	'unread|v:big|cedsOptionCode|"12"',
]);
checkEqual('a reference to one', unreadIn({ nodeList: [withProperty(boxNode, { crossRefs: '[{"raw":"12"}]' })] }), [
	'unread|edfi:domainEntitySubclass/Box|crossRefs|"[{\\"raw\\":\\"12\\"}]"',
]);
checkEqual('two names that differ', unreadIn({ nodeList: [withProperty(paintNode, { sharedPropertyName: 'Dye' })] }), [
	'unread|p:paint|sharedPropertyName|"Dye"',
]);
checkEqual('an edge nobody reads', unreadIn({ nodeList: memberNodeList, edgeList: [makeEdge('edfi:domainEntity/Box', 'SMELLS_OF', 'edfi:association/BoxLid')] }), [
	'unread|edfi:domainEntity/Box SMELLS_OF edfi:association/BoxLid',
]);

// --------------------------------------------------
// WHAT ISN'T METAED

checkIncludes('a word that is no phrase', faultOf('Choice A\n smells good'), 'box.metaed, line 2: expected a MetaEd phrase, found smells');
checkIncludes('a text that is missing', faultOf('Choice A\n documentation is'), 'line 2: expected a prose, found is');

finish();
