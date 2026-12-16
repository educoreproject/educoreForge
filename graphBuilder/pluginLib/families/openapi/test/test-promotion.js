'use strict';

const addStatement = require('../../../promotion/addStatement');
const makeReadSourceDocuments = require('../lib/promotion/readSourceDocuments');
const makeReadGraph = require('../lib/promotion/readGraph');
const referencedKeywords = require('../lib/referencedKeywords.json');
const dereferencedKeywords = require('../lib/dereferenced/dereferencedKeywords.json');
const { compareStatements } = require('../../../../toolLib/promotion/lib/compareStatements');
const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');

// --------------------------------------------------
// HELPERS

const makeReaders = ({ openapiProfile, keywordTableByPosition }) => {
	const readSource = makeReadSourceDocuments({ addStatement, openapiProfile });
	const readGraph = makeReadGraph({
		addStatement,
		openapiProfile,
		keywordTableByPosition,
		stableUriPropertyName: 'petStableId',
	});
	const compare = ({ documentList, nodeList, edgeList }) => {
		const source = readSource({ documentList });
		const graph = readGraph({ nodeList, edgeList });
		const { lostList, inventedList, explicitlyOmittedTotal } = compareStatements({
			sourceStatementByKey: source.statementByKey,
			graphStatementByKey: graph.statementByKey,
		});
		return {
			faultList: [...source.faultList, ...graph.faultList],
			lostList: lostList.map(({ statementKey }) => statementKey),
			inventedList: inventedList.map(({ statementKey }) => statementKey),
			leftOutCount: explicitlyOmittedTotal,
		};
	};
	return { compare };
};

const makeNode = (role, stableId, propertyByName) => ({
	stableId,
	role,
	propertyByName: { petStableId: stableId, path: 'x', depth: 1, ...propertyByName },
});
const makeEdge = (edgeType, fromStableId, toStableId, propertyByName) => ({
	edgeType,
	fromStableId,
	toStableId,
	propertyByName: { provenanceTier: 'structural', ...propertyByName },
});

const without = (stableId, { nodeList, edgeList, ...others }) => ({
	...others,
	nodeList: nodeList.filter((node) => node.stableId !== stableId),
	edgeList: edgeList.filter(({ fromStableId, toStableId }) => ![fromStableId, toStableId].includes(stableId)),
});
const withProperty = (stableId, propertyByName, { nodeList, ...others }) => ({
	...others,
	nodeList: nodeList.map((node) =>
		node.stableId === stableId ? { ...node, propertyByName: { ...node.propertyByName, ...propertyByName } } : node
	),
});
const withEdge = (edge, { edgeList, ...others }) => ({ ...others, edgeList: [...edgeList, edge] });
const withNode = (node, { nodeList, ...others }) => ({ ...others, nodeList: [...nodeList, node] });

const clean = { faultList: [], lostList: [], inventedList: [] };

// --------------------------------------------------
// A DOCUMENT WITH $ref

const withReferences = makeReaders({
	openapiProfile: {
		sourceLayout: 'referencedSingleFile',
		schemaExclusionList: ['Unwanted'],
		listValuedVendorExtensionNameList: ['x-tag-list'],
		enumMemberTextDeclarationList: [
			{ enumObjectPointer: 'Pet/properties/kind', statedValue: 1.1, carriedText: '1.1' },
		],
		statementOmissionDeclaration: { emptyValueKeywordList: [], enumMemberRepeatList: [] },
	},
	keywordTableByPosition: referencedKeywords.keywordTableByPosition,
});

const petSchema = {
	type: 'object',
	'x-tag-list': ['a', 'b'],
	required: ['a/b'],
	properties: {
		'a/b': { type: 'array', items: { type: 'string', format: 'uri' } },
		kind: { type: 'string', enum: [1.1, 'cat'] },
		owner: { anyOf: [{ $ref: '#/components/schemas/Person' }, { type: 'string' }] },
	},
};
const makeDocument = (schemas) => ({
	sourceFileName: 'pets.json',
	document: {
		openapi: '3.0.1',
		components: { schemas: { Person: { properties: {} }, Unwanted: { type: 'string' }, ...schemas }, parameters: { limit: {} } },
	},
});

const referenced = {
	documentList: [makeDocument({ Pet: petSchema, Person: { description: 'Who owns one.' } })],
	nodeList: [
		makeNode('DmeStandardRoot', 'root', { name: 'Pets' }),
		makeNode('DmeClass', 'Pet', { name: 'Pet', dataType: 'object', xTagList: '["a","b"]' }),
		makeNode('DmeClass', 'Person', { name: 'Person', description: 'Who owns one.' }),
		makeNode('DmeProperty', 'ab', {
			...{ name: 'a/b', isRequired: true, dataType: 'array' },
			...{ itemsDataType: 'string', itemsDataFormat: 'uri' },
		}),
		makeNode('DmeProperty', 'kind', { name: 'kind', isRequired: false, dataType: 'string' }),
		makeNode('DmeProperty', 'owner', {
			name: 'owner',
			isRequired: false,
			compositionBranches: '[{"locator":"/anyOf/1","construct":"anyOf","dataType":"string"}]',
		}),
		makeNode('DmeOptionSet', 'kinds', { name: 'kind', enumLocator: '/enum' }),
		makeNode('DmeOptionValue', 'kind11', { name: '1.1' }),
		makeNode('DmeOptionValue', 'kindCat', { name: 'cat' }),
		makeNode('DmeEmbedText', 'text', { text: 'Who owns one.' }),
	],
	edgeList: [
		makeEdge('HAS_CLASS', 'root', 'Pet'),
		makeEdge('HAS_CLASS', 'root', 'Person'),
		makeEdge('HAS_PROPERTY', 'Pet', 'ab'),
		makeEdge('HAS_PROPERTY', 'Pet', 'kind'),
		makeEdge('HAS_PROPERTY', 'Pet', 'owner'),
		makeEdge('HAS_OPTION_SET', 'kind', 'kinds'),
		makeEdge('HAS_VALUE', 'kinds', 'kind11'),
		makeEdge('HAS_VALUE', 'kinds', 'kindCat'),
		makeEdge('REFERENCES', 'owner', 'Person', { locator: '/anyOf/0/$ref', referenceConstruct: 'anyOf' }),
		makeEdge('EMBEDS_TEXT_OF', 'text', 'Person', { propertyNameList: 'description' }),
	],
};
const { compare } = withReferences;

checkEqual('a graph that says what the source says', compare(referenced), { ...clean, leftOutCount: 4 });

const declared = 'schema|Pet|/properties/kind|declared';
checkEqual('another type', compare(withProperty('kind', { dataType: 'number' }, referenced)), {
	...clean,
	lostList: ['schema|Pet|/properties/kind/type|"string"'],
	inventedList: ['schema|Pet|/properties/kind/type|"number"'],
	leftOutCount: 4,
});
checkEqual('a property nobody reads', compare(withProperty('kind', { colour: 'red' }, referenced)).inventedList, [
	'unread|kind|colour|"red"',
]);
checkEqual(
	'in a branch too',
	compare(withProperty('owner', { compositionBranches: '[{"locator":"/anyOf/1","dataType":"string","odd":1}]' }, referenced))
		.inventedList,
	['unread|owner|compositionBranches/anyOf/1/odd|1']
);
checkEqual('no longer required', compare(withProperty('ab', { isRequired: false }, referenced)).lostList, [
	'schema|Pet|/required/*|"a/b"',
]);
checkEqual('an option value is gone', compare(without('kindCat', referenced)).lostList, [
	'schema|Pet|/properties/kind/enum/*|"cat"',
]);
checkEqual('a property is gone', compare(without('ab', referenced)).lostList.length, 5);
checkEqual('a property that nothing holds', compare({
	...referenced,
	edgeList: referenced.edgeList.filter(({ toStableId }) => toStableId !== 'kind'),
}).inventedList.slice(0, 1), ['unread|kind|DmeProperty|no path leads from the root to this node']);

// every edge to one of these nodes begins at another node
const withOwner = (ownerByStableId, { edgeList, ...others }) => ({
	...others,
	edgeList: edgeList.map((edge) => ({ ...edge, fromStableId: ownerByStableId[edge.toStableId] || edge.fromStableId })),
});
const unplaced = (stableId, role) => `unread|${stableId}|${role}|no path leads from the root to this node`;

checkEqual('a property of another class', compare(withOwner({ kind: 'Person' }, referenced)).lostList[0], declared);
checkEqual('a class and its property that hold each other', compare(withOwner({ Pet: 'ab' }, referenced)).inventedList.slice(0, 2), [
	unplaced('Pet', 'DmeClass'),
	unplaced('ab', 'DmeProperty'),
]);
checkIncludes('a class that another class holds', compare(withOwner({ Pet: 'Person' }, referenced)).inventedList.join(), unplaced('Pet', 'DmeClass'));
checkEqual('a role nobody reads', compare(withNode(makeNode('DmeOdd', 'odd', {}), referenced)).inventedList, [
	'unread|odd|DmeOdd|no rule reads this role',
]);
checkEqual('an edge nobody reads', compare(withEdge(makeEdge('LIKES', 'kind', 'Person'), referenced)).inventedList, [
	'unread|LIKES|kind|Person',
]);
checkEqual('a property on an edge', compare(withEdge(makeEdge('REFERENCES', 'kind', 'Person', { locator: '/x', odd: 1 }), referenced)).inventedList, [
	'unread|REFERENCES|kind|Person|odd|1',
	'schema|Pet|/properties/kind/x|"#/components/schemas/Person"',
]);
checkEqual('a node held twice', compare(withEdge(makeEdge('HAS_PROPERTY', 'Person', 'kind'), referenced)).inventedList, [
	'unread|HAS_PROPERTY|Person|kind|this node is held already',
]);
checkEqual(
	'an option set without values',
	compare(withEdge(makeEdge('HAS_OPTION_SET', 'ab', 'none'), withNode(makeNode('DmeOptionSet', 'none', { enumLocator: '/enum' }), referenced))).inventedList,
	['unread|none|DmeOptionSet|this node says nothing']
);
checkIncludes(
	'two nodes at one place',
	compare(withEdge(makeEdge('HAS_PROPERTY', 'Pet', 'kind2'), withNode(makeNode('DmeProperty', 'kind2', { name: 'kind' }), referenced))).faultList.join(),
	`${declared} is there twice`
);
checkIncludes('an edge to nowhere', compare(withEdge(makeEdge('REFERENCES', 'kind', 'gone'), referenced)).faultList.join(), 'leads nowhere');

const changedSource = (schema) => ({ ...referenced, documentList: [makeDocument({ Pet: { ...petSchema, ...schema }, Person: { description: 'Who owns one.' } })] });
checkEqual('a new keyword in the source', compare(changedSource({ maxProperties: 3 })).lostList, ['schema|Pet|/maxProperties|3']);
checkEqual('an empty one that no profile lists', compare(changedSource({ description: '' })).lostList, ['schema|Pet|/description|""']);
checkEqual('required twice', compare(changedSource({ required: ['a/b', 'a/b'] })).lostList, ['schema|Pet|/required/*@repeat2|"a/b"']);
checkIncludes('no schemas', compare({ ...referenced, documentList: [{ sourceFileName: 'x.json', document: {} }] }).faultList.join(), 'x.json has no components.schemas');

// --------------------------------------------------
// TWO DOCUMENTS WITHOUT $ref

const withoutReferences = makeReaders({
	openapiProfile: {
		sourceLayout: 'dereferencedMultiFile',
		schemaExclusionList: [],
		listValuedVendorExtensionNameList: [],
		enumMemberTextDeclarationList: [],
		statementOmissionDeclaration: {
			emptyValueKeywordList: ['format'],
			enumMemberRepeatList: [{ enumObjectPointer: 'Pet/properties/size', memberText: 'big' }],
		},
	},
	keywordTableByPosition: dereferencedKeywords.keywordTableByPosition,
});

const colour = { title: 'Colour', type: 'string', enum: ['r', 'g'], enumNames: ['Red', 'Green'] };
const twin = { ...colour, description: 'A copy elsewhere.' };
const dereferencedPet = {
	links: [{ rel: 'self' }],
	required: ['name'],
	allOf: [{ ...colour, description: 'Its colour.' }, { title: 'Plain' }],
	properties: {
		size: { type: 'string', format: '', enum: ['big', 'big'] },
		coat: { description: 'The colour of its coat.', enumNames: ['Red', 'Green'], enum: ['r', 'g'], type: 'string', title: 'Colour' },
		home: { type: 'object', properties: { properties: { type: 'string', format: 'uri' } } },
	},
};
const dereferenced = {
	documentList: [
		{ sourceFileName: 'a.json', document: { info: {}, components: { schemas: { Twin: twin, Colour: colour, Pet: dereferencedPet } } } },
		{ sourceFileName: 'b.json', document: { components: { schemas: { Colour: colour } } } },
	],
	nodeList: [
		makeNode('DmeStandardRoot', 'root', {}),
		makeNode('DmeOptionSet', 'Colour', {
			...{ name: 'Colour', schemaTitle: 'Colour', dataType: 'string' },
			...{ enumLocator: '/enum', bundleMembership: '["a.json","b.json"]' },
		}),
		makeNode('DmeOptionValue', 'r', { name: 'r', enumName: 'Red' }),
		makeNode('DmeOptionValue', 'g', { name: 'g', enumName: 'Green' }),
		makeNode('DmeOptionSet', 'Twin', {
			...{ name: 'Twin', schemaTitle: 'Colour', dataType: 'string', description: 'A copy elsewhere.' },
			...{ enumLocator: '/enum', bundleMembership: '["a.json"]' },
		}),
		makeNode('DmeOptionValue', 'twinR', { name: 'r', enumName: 'Red' }),
		makeNode('DmeOptionValue', 'twinG', { name: 'g', enumName: 'Green' }),
		makeNode('DmeClass', 'Pet', {
			...{ name: 'Pet', bundleMembership: '["a.json"]', linkDescriptions: '[{"rel":"self"}]' },
			compositionBranches: '[{"locator":"/allOf/1","construct":"allOf","schemaTitle":"Plain"}]',
			matchedSiteDescriptions: '[{"locator":"/allOf/0","description":"Its colour."}]',
			requiredNamesFromComposition: '["name"]',
		}),
		makeNode('DmeProperty', 'size', { name: 'size', isRequired: false, dataType: 'string' }),
		makeNode('DmeOptionSet', 'sizes', { name: 'size', enumLocator: '/enum' }),
		makeNode('DmeOptionValue', 'big', { name: 'big' }),
		makeNode('DmeProperty', 'coat', { name: 'coat', isRequired: false, description: 'The colour of its coat.' }),
		makeNode('DmeProperty', 'home', { name: 'home', isRequired: false }),
		makeNode('DmeClass', 'homeClass', { name: 'Pet.home.inline', dataType: 'object', sitePointer: '/properties/home' }),
		makeNode('DmeProperty', 'homeProperty', { name: 'properties', isRequired: false, dataType: 'string', dataFormat: 'uri' }),
	],
	edgeList: [
		makeEdge('HAS_OPTION_SET', 'root', 'Colour'),
		makeEdge('HAS_VALUE', 'Colour', 'r'),
		makeEdge('HAS_VALUE', 'Colour', 'g'),
		makeEdge('HAS_OPTION_SET', 'root', 'Twin'),
		makeEdge('HAS_VALUE', 'Twin', 'twinR'),
		makeEdge('HAS_VALUE', 'Twin', 'twinG'),
		makeEdge('HAS_CLASS', 'root', 'Pet'),
		makeEdge('HAS_PROPERTY', 'Pet', 'size'),
		makeEdge('HAS_OPTION_SET', 'size', 'sizes'),
		makeEdge('HAS_VALUE', 'sizes', 'big'),
		makeEdge('HAS_PROPERTY', 'Pet', 'coat'),
		makeEdge('HAS_PROPERTY', 'Pet', 'home'),
		makeEdge('HAS_PROPERTY', 'homeClass', 'homeProperty'),
		makeEdge('REFERENCES', 'Pet', 'Colour', { locator: '/allOf/0', referenceConstruct: 'allOf' }),
		makeEdge('REFERENCES', 'coat', 'Colour', { locator: '', referenceConstruct: 'inline' }),
		makeEdge('REFERENCES', 'home', 'homeClass', { locator: '', referenceConstruct: 'inlineObject' }),
	],
};
const compareCopies = withoutReferences.compare;

checkEqual('copies are references again', compareCopies(dereferenced), { ...clean, leftOutCount: 3 });
checkEqual('a name on the wrong member', compareCopies(withProperty('r', { enumName: 'Rot' }, dereferenced)).lostList, [
	'schema|Colour|/enumNames@"r"|"Red"',
]);
checkEqual('a component in one file only', compareCopies(withProperty('Colour', { bundleMembership: '["a.json"]' }, dereferenced)).lostList, [
	'file|b.json|schema|Colour',
]);
checkEqual('an object at another place', compareCopies({
	...dereferenced,
	edgeList: dereferenced.edgeList.map((edge) =>
		edge.toStableId === 'homeClass' ? makeEdge('REFERENCES', 'home', 'homeClass', { locator: '/items' }) : edge
	),
}).lostList, [
	'schema|Pet|/properties/home/type|"object"',
	'schema|Pet|/properties/home/properties/properties|declared',
	'schema|Pet|/properties/home/properties/properties/type|"string"',
	'schema|Pet|/properties/home/properties/properties/format|"uri"',
]);

finish();
