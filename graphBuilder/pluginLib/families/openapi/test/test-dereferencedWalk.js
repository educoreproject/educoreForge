'use strict';

const { checkEqual, checkIncludes, finish } = require('../../../../test/testKit');
const vocabulary = require('../../../vocabulary/vocabulary.json');
const dereferencedWalk = require('../lib/dereferencedWalk');

const openapiProfile = {
	stableIdPrefix: 'pets:',
	perStandardLabelByRole: { DmeClass: 'PetClass', DmeProperty: 'PetProperty', DmeOptionSet: 'PetSet', DmeOptionValue: 'PetValue' },
	schemaExclusionList: ['Hidden'],
	statementOmissionDeclaration: {
		emptyValueKeywordList: ['format'],
		enumMemberRepeatList: [{ enumObjectPointer: 'Pet/properties/size', memberText: 'big' }],
	},
};

const walk = (...schemasList) => {
	const nodeList = [];
	const edgeList = [];
	const { walkDocument } = dereferencedWalk({
		vocabulary: { rootEdgeTypeFor: ({ role }) => vocabulary.rootEdgeTypeByRole[role] },
		openapiProfile,
	});
	const { faultList } = walkDocument({
		documentList: schemasList.map((schemas, index) => ({
			sourceFileName: `${index + 1}.json`,
			document: { components: { schemas } },
		})),
		graphKit: {
			rootStableId: 'pets:root',
			makeNode: (node) => nodeList.push(node),
			addEdge: ({ origin, ...edge }) => edgeList.push(edge),
			addOptionValue: (optionValue) => nodeList.push({ ...optionValue, stableId: optionValue.optionValueStableId }),
		},
	});
	const nodeNamed = (stableId) => nodeList.find((node) => node.stableId === stableId);
	const referencesFrom = (fromStableId) =>
		edgeList
			.filter((edge) => edge.edgeType === 'REFERENCES' && edge.fromStableId === fromStableId)
			.map(({ toStableId, edgeProperties }) => [toStableId, edgeProperties.referenceConstruct, edgeProperties.locator]);
	return { nodeList, edgeList, faultList, nodeNamed, referencesFrom };
};

// --------------------------------------------------
// COPIES OF COMPONENTS, IN TWO FILES

const owner = { title: 'Owner', description: 'A person.', type: 'object', properties: { name: { type: 'string', format: '' } } };
const colour = { description: 'A colour.', type: 'string', enum: ['red', 'off white'], enumNames: ['Red', 'Off-white'] };

const copies = walk(
	{
		Owner: owner,
		Colour: colour,
		Hidden: { odd: 1 },
		Pet: {
			type: 'object',
			required: ['owner'],
			properties: {
				owner: { ...owner, description: 'Who feeds it.' },
				keepers: { type: 'array', items: { type: 'object', properties: owner.properties, title: 'Owner', description: 'One.' } },
				colour,
				size: { enum: ['big', 'small', 'big'] },
			},
		},
	},
	{ Owner: owner }
);

checkEqual('no faults', copies.faultList, []);
checkEqual('every node, in order', copies.nodeList.map(({ stableId }) => stableId), [
	'pets:Owner',
	'pets:Owner/name',
	'pets:codeList/Colour',
	'pets:codeList/Colour/red',
	'pets:codeList/Colour/off%20white',
	'pets:Pet',
	'pets:Pet/owner',
	'pets:Pet/keepers',
	'pets:Pet/colour',
	'pets:Pet/size',
	'pets:Pet/size/enum',
	'pets:Pet/size/enum/big',
	'pets:Pet/size/enum/small',
]);
checkEqual('the files a component is in', copies.nodeNamed('pets:Owner').carriedProperties.bundleMembership, '["1.json","2.json"]');
checkEqual('an empty text that is expected is left out', copies.nodeNamed('pets:Owner/name').carriedProperties, {
	dataType: 'string',
	isRequired: false,
});
checkEqual('the name of a member', copies.nodeNamed('pets:codeList/Colour/off%20white').carriedProperties, { enumName: 'Off-white' });
checkEqual('the paths of a set and a member', [copies.nodeNamed('pets:Pet/size/enum').structural.path, copies.nodeNamed('pets:Pet/size/enum/big').path], [
	'Pet/properties/size/enum',
	'Pet/properties/size/enum.big',
]);
checkEqual('a copy keeps its own description', copies.nodeNamed('pets:Pet/owner').description, 'Who feeds it.');
checkEqual('and carries only the name', copies.nodeNamed('pets:Pet/owner').carriedProperties, {
	isRequired: true,
	referencedSchemaNames: 'Owner',
});
checkEqual('a list of copies', copies.nodeNamed('pets:Pet/keepers').carriedProperties, {
	dataType: 'array',
	itemsDescription: 'One.',
	isRequired: false,
	referencedSchemaNames: 'Owner',
});
checkEqual('the reference of a copy', copies.referencesFrom('pets:Pet/owner'), [['pets:Owner', 'inline', '']]);
checkEqual('of a list of copies', copies.referencesFrom('pets:Pet/keepers'), [['pets:Owner', 'inlineItems', '/items']]);
checkEqual('of a copied code list', copies.referencesFrom('pets:Pet/colour'), [['pets:codeList/Colour', 'inline', '']]);
checkEqual(
	'what the root holds',
	copies.edgeList.filter(({ fromStableId }) => fromStableId === 'pets:root').map(({ edgeType, toStableId }) => [edgeType, toStableId]),
	[
		['HAS_CLASS', 'pets:Owner'],
		['HAS_OPTION_SET', 'pets:codeList/Colour'],
		['HAS_CLASS', 'pets:Pet'],
	]
);

// --------------------------------------------------
// CLASSES INSIDE OTHER NODES

const inside = walk({
	Pet: {
		properties: {
			'food/drink': {
				type: 'object',
				description: 'What it eats.',
				properties: { meals: { type: 'array', items: { title: 'Meal', description: 'One meal.', properties: {} } } },
			},
		},
	},
});
checkEqual('every node inside', inside.nodeList.map(({ stableId, name }) => [stableId, name]), [
	['pets:Pet', 'Pet'],
	['pets:Pet/food/drink', 'food/drink'],
	['pets:Pet/food/drink/inline', 'Pet.food/drink.inline'],
	['pets:Pet/food/drink/inline/meals', 'meals'],
	['pets:Pet/food/drink/inline/meals/items', 'Meal'],
]);
checkEqual('the property has the description', inside.nodeNamed('pets:Pet/food/drink').description, 'What it eats.');
checkEqual('and not the class', inside.nodeNamed('pets:Pet/food/drink/inline').description, undefined);
checkEqual('a class in a list has its own', inside.nodeNamed('pets:Pet/food/drink/inline/meals/items').description, 'One meal.');
checkEqual('where it stands', inside.nodeNamed('pets:Pet/food/drink/inline/meals/items').carriedProperties, {
	schemaTitle: 'Meal',
	siteRootSchemaName: 'Pet',
	sitePointer: '/properties/food~1drink/properties/meals/items',
});
checkEqual('its reference', inside.referencesFrom('pets:Pet/food/drink'), [['pets:Pet/food/drink/inline', 'inlineObject', '']]);

// --------------------------------------------------
// THE PARTS OF A CLASS

const parts = walk({
	Owner: owner,
	Owners: { type: 'array', items: { type: 'string', pattern: '^x' } },
	Pet: {
		required: ['name'],
		allOf: [{ ...owner, description: 'It is like one.' }, { type: 'string', format: 'x' }, { properties: {} }],
		definitions: { Local: { type: 'string' } },
	},
});
checkEqual('no faults in the parts', parts.faultList, []);
checkEqual('the items of a class', parts.nodeNamed('pets:Owners').carriedProperties, {
	dataType: 'array',
	itemsDataType: 'string',
	itemsValuePattern: '^x',
	bundleMembership: '["1.json"]',
});
checkEqual('what the parts leave on the class', parts.nodeNamed('pets:Pet').carriedProperties, {
	requiredNamesFromComposition: '["name"]',
	compositionBranches: '[{"locator":"/allOf/1","construct":"allOf","dataType":"string","dataFormat":"x"}]',
	matchedSiteDescriptions: '[{"locator":"/allOf/0","description":"It is like one."}]',
	bundleMembership: '["1.json"]',
	referencedSchemaNames: 'Owner',
});
checkEqual('the references of a class', parts.referencesFrom('pets:Pet'), [
	['pets:Owner', 'allOf', '/allOf/0'],
	['pets:Pet/allOf/2', 'allOf', '/allOf/2'],
	['pets:Pet/definitions/Local', 'definitions', '/definitions/Local'],
]);

const twice = walk({ Owner: owner, Pet: { anyOf: [{ ...owner }, { ...owner }], properties: { note: { type: 'object' } } } });
checkEqual('a name is written once', twice.nodeNamed('pets:Pet').carriedProperties.referencedSchemaNames, 'Owner');
checkEqual('an object without properties is a class', twice.referencesFrom('pets:Pet/note'), [['pets:Pet/note/inline', 'inlineObject', '']]);
const silent = walk({ Name: { type: 'string' }, Pet: { items: { type: 'string' } } });
checkEqual('a copy without a description leaves none', silent.nodeNamed('pets:Pet').carriedProperties, {
	bundleMembership: '["1.json"]',
	referencedSchemaNames: 'Name',
});

// --------------------------------------------------
// TWO COMPONENTS WITH THE SAME CONTENT

const twin = { title: 'Twin', properties: {} };
const tie = walk({ twin, Twin: twin, Pet: { properties: { one: twin } } });
checkEqual('the title decides between two', tie.referencesFrom('pets:Pet/one'), [['pets:Twin', 'inline', '']]);

// --------------------------------------------------
// WHAT HAS NO RULE IS NAMED

const faultOf = (...schemasList) => walk(...schemasList).faultList.join('; ');
const faultOfProperty = (propertyShape) => faultOf({ Pet: { properties: { odd: propertyShape } } });
checkIncludes('a tie no title decides', faultOf({ one: twin, two: twin }, { Pet: { properties: { a: twin } } }), 'the content of one, two');
checkIncludes('a component that differs', faultOf({ Pet: { type: 'object' } }, { Pet: { type: 'string' } }), 'not the same in 2.json as in 1.json');
checkIncludes('a component that is no schema', faultOf({ Pet: 4 }), 'Pet: in 1.json, this is not a schema');
checkIncludes('required that is no list', faultOf({ Pet: { required: true } }), 'Pet: in 1.json, required is not a list');
checkIncludes('a composition that is no list', faultOfProperty({ allOf: {} }), 'odd: allOf is not a list');
checkIncludes('properties that are a list', faultOfProperty({ properties: [{}] }), 'odd: properties is not an object');
checkIncludes('definitions that are nothing', faultOfProperty({ definitions: null }), 'odd: definitions is not an object');
checkIncludes('a member with two names', faultOf({ Pet: { properties: { size: { enum: ['big', 'big'], enumNames: ['A', 'B'] } } } }), 'gives it two names');
checkIncludes('a keyword', faultOfProperty({ multipleOf: 4 }), 'Pet/properties/odd: the keyword multipleOf');
checkIncludes('a wrong kind', faultOfProperty({ type: ['string', 'null'] }), 'not what this keyword may hold');
checkIncludes('an empty text', faultOfProperty({ description: '' }), 'odd/description: it is empty');
checkIncludes('a property that is no schema', faultOfProperty('x'), 'Pet/properties/odd: this is not a schema');
checkIncludes('a member that is not text', faultOfProperty({ enum: [3] }), 'odd/enum: it is not a list of texts');
checkIncludes('names without an enum', faultOfProperty({ enumNames: ['a'] }), 'odd/enum: it is not a list of texts');
checkIncludes('a name too few', faultOfProperty({ enum: ['a', 'b'], enumNames: ['A'] }), 'one name for each member');
checkIncludes('a keyword of a list', faultOfProperty({ items: { minLength: 1 } }), 'odd/items: the keyword minLength');
checkIncludes('an enum on the items of a class', faultOf({ Pet: { items: { enum: ['a'] } } }), 'no node to hang this on');
checkIncludes('required names nothing', faultOf({ Pet: { required: ['even'], properties: {} } }), 'even is not one');
checkEqual(
	'a repeated member that is not expected is left for the graph kit to refuse',
	walk({ Pet: { properties: { odd: { enum: ['a', 'a'] } } } }).nodeList.filter(({ name }) => name === 'a').length,
	2
);

finish();
