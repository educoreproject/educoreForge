'use strict';

const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../../test/testKit');
const vocabulary = require('../../../vocabulary/vocabulary.json');
const referencedWalk = require('../lib/referencedWalk');
const makeStableIds = require('../lib/stableIds');

const openapiProfile = {
	stableIdPrefix: 'pets:',
	perStandardLabelByRole: { DmeClass: 'PetClass', DmeProperty: 'PetProperty', DmeOptionSet: 'PetSet', DmeOptionValue: 'PetValue' },
	schemaExclusionList: ['Hidden'],
	listValuedVendorExtensionNameList: ['x-2nd-uses'],
	enumMemberTextDeclarationList: [{ enumObjectPointer: 'Pet/properties/size/anyOf/0', statedValue: 1.5, carriedText: '1.5' }],
};

const petSchemas = {
	Pet: {
		type: 'object',
		description: 'An animal.',
		required: ['owner'],
		'x-class-pid': 'p1',
		properties: {
			owner: { $ref: '#/components/schemas/Owner' },
			friends: { type: 'array', minItems: 1, items: { $ref: '#/components/schemas/Pet' }, 'x-2nd-uses': ['play'] },
			size: { anyOf: [{ type: 'string', enum: ['so so', 1.5] }, { type: 'string', pattern: '^x' }] },
		},
	},
	Owner: { properties: {} },
	Hidden: { anything: 1 },
};

const walk = (schemas) => {
	const nodeList = [];
	const edgeList = [];
	const { walkDocument } = referencedWalk({
		vocabulary: { rootEdgeTypeFor: ({ role }) => vocabulary.rootEdgeTypeByRole[role] },
		openapiProfile,
	});
	const { faultList } = walkDocument({
		documentList: [{ sourceFileName: 'pets.json', document: { components: { schemas } } }],
		graphKit: {
			rootStableId: 'pets:root',
			makeNode: (node) => nodeList.push(node),
			addEdge: ({ origin, ...edge }) => edgeList.push(edge),
			addOptionValue: (optionValue) => nodeList.push({ ...optionValue, stableId: optionValue.optionValueStableId }),
		},
	});
	return { nodeList, edgeList, faultList };
};

// --------------------------------------------------
// THE SAMPLE

const { nodeList, edgeList, faultList } = walk(petSchemas);
const nodeNamed = (stableId) => nodeList.find((node) => node.stableId === stableId);

checkEqual('no faults', faultList, []);
checkEqual('every node, in order', nodeList.map(({ stableId }) => stableId), [
	'pets:Pet',
	'pets:Pet/owner',
	'pets:Pet/friends',
	'pets:Pet/size',
	'pets:Pet/size/enum',
	'pets:Pet/size/enum/so%20so',
	'pets:Pet/size/enum/1.5',
	'pets:Owner',
]);
checkEqual('what a schema carries', nodeNamed('pets:Pet').carriedProperties, { dataType: 'object', xClassPid: 'p1' });
checkEqual('its description', nodeNamed('pets:Pet').description, 'An animal.');
checkEqual('a required reference', nodeNamed('pets:Pet/owner').carriedProperties, { isRequired: true, referencedSchemaNames: 'Owner' });
checkEqual('a list', nodeNamed('pets:Pet/friends').carriedProperties, {
	dataType: 'array',
	minItems: 1,
	x_2ndUses: '["play"]',
	isRequired: false,
	referencedSchemaNames: 'Pet',
});
checkEqual('branches', JSON.parse(nodeNamed('pets:Pet/size').carriedProperties.compositionBranches), [
	{ locator: '/anyOf/0', construct: 'anyOf', dataType: 'string' },
	{ locator: '/anyOf/1', construct: 'anyOf', dataType: 'string', valuePattern: '^x' },
]);
checkEqual('where the enum stands', nodeNamed('pets:Pet/size/enum').carriedProperties, { enumLocator: '/anyOf/0/enum' });
checkEqual('a member keeps its text', nodeNamed('pets:Pet/size/enum/so%20so').name, 'so so');
checkEqual(
	'the references',
	edgeList.filter(({ edgeType }) => edgeType === 'REFERENCES').map(({ toStableId, edgeProperties }) => [toStableId, edgeProperties]),
	[
		['pets:Owner', { referenceConstruct: '$ref', locator: '/$ref' }],
		['pets:Pet', { referenceConstruct: 'items', locator: '/items/$ref' }],
	]
);
checkTrue('the root holds the classes', edgeList.some(({ edgeType, toStableId }) => edgeType === 'HAS_CLASS' && toStableId === 'pets:Owner'));

// --------------------------------------------------
// WHAT HAS NO RULE IS NAMED

const faultOf = (propertyShape, schema = {}) =>
	walk({ Pet: { properties: { odd: propertyShape }, ...schema } }).faultList.join('; ');
checkIncludes('a keyword', faultOf({ maximum: 4 }), 'Pet/properties/odd/maximum');
checkIncludes('a reference elsewhere', faultOf({ $ref: 'other.json#/Pet' }), 'not a schema of this document');
checkIncludes('a wrong kind', faultOf({ type: ['string', 'null'] }), 'not what this keyword may hold');
checkIncludes('a member that is not text', faultOf({ enum: [3] }), 'the member 3');
checkIncludes('an extension', faultOf({ 'x-new': { a: 1 } }), 'x-new');
checkIncludes('required names nothing', faultOf({ type: 'string' }, { required: ['even'] }), 'even is not one');
checkIncludes('required that is no list', faultOf({}, { required: true }), 'Pet: required is not a list');
checkIncludes('properties that are a list', walk({ Pet: { properties: [{}] } }).faultList.join(), 'Pet: properties is not an object');
checkIncludes('a branch that is no list', faultOf({ oneOf: {} }), 'odd: oneOf is not a list');
checkIncludes('a branch that says nothing', faultOf({ oneOf: [{}] }), 'odd/oneOf/0: a branch that says nothing');
checkIncludes('a schema without properties', walk({ Pet: { type: 'object' } }).faultList.join(), 'without properties');

checkEqual(
	'what an ID encodes',
	makeStableIds({ stableIdPrefix: 'a:' }).forMember({ optionSetStableId: 'a:B/c/enum', memberText: "d/e's (ü)" }),
	'a:B/c/enum/d%2Fe%27s%20%28%C3%BC%29'
);

finish();
