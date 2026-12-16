'use strict';

// A small model typed by hand, and a graphKit that only writes down what it is asked.

const { buildEdfiGraph } = require('../lib/graph/buildEdfiGraph');
const { nameOfProperty } = require('../lib/graph/makePropertyNodes');
const vocabulary = require('../../../pluginLib/vocabulary/vocabulary');
const { checkEqual, finish } = require('../../../test/testKit');

const makeConstruct = (constructType, constructName, others) => ({
	constructType,
	constructName,
	sourceLineNumber: 1,
	sourceInputName: 'core',
	sourceFileRelativePath: `core/${constructName}.metaed`,
	...others,
});

const build = ({ constructList, codeValueListByDescriptorName = {} }) => {
	const nodeList = [];
	const edgeList = [];
	const graphKit = {
		rootStableId: 'edfi:root',
		makeNode: (node) => nodeList.push(node),
		addOptionValue: (value) => nodeList.push(value),
		addEdge: ({ origin, edgeProperties, ...edge }) => edgeList.push({ ...edge, ...(edgeProperties && { edgeProperties }) }),
	};
	const result = buildEdfiGraph({ parsed: { constructList, codeValueListByDescriptorName }, graphKit, vocabulary });
	const edgeTextList = edgeList.map(({ fromStableId, edgeType, toStableId }) => `${fromStableId} ${edgeType} ${toStableId}`);
	return { ...result, nodeList, edgeList, edgeTextList };
};

// --------------------------------------------------
// THE NAME OF A PROPERTY

checkEqual('a role comes before the name', nameOfProperty({ propertyName: 'City', roleNameName: 'Birth' }), 'BirthCity');
checkEqual('the same role is written once', nameOfProperty({ propertyName: 'City', roleNameName: 'City' }), 'City');
checkEqual('a shared type gives its name', nameOfProperty({ sharedTypeName: 'URI' }), 'URI');
checkEqual('unless the property has its own', nameOfProperty({ sharedTypeName: 'URI', sharedPropertyName: 'Page' }), 'Page');

// --------------------------------------------------
// A MODEL

const model = build({
	constructList: [
		makeConstruct('abstractEntity', 'Thing'),
		makeConstruct('domainEntitySubclass', 'Parcel', {
			baseName: 'Thing',
			documentationText: 'A box.',
			metaEdId: '7',
			propertyList: [
				{ propertyType: 'boolean', propertyName: 'Fragile', sourceLineNumber: 4 },
				{ propertyType: 'descriptor', propertyName: 'Colour', mergeDirectiveList: [{ sourcePropertyPath: 'A', targetPropertyPath: 'B' }] },
				{ propertyType: 'domainEntity', propertyName: 'Thing', roleNameName: 'Other' },
			],
		}),
		makeConstruct('domainEntityExtension', 'Parcel', { extendeeName: 'Parcel' }),
		makeConstruct('descriptor', 'Colour', { optionItemList: [{ shortDescription: 'Grey', metaEdId: '9' }] }),
		makeConstruct('enumeration', 'Size', { optionItemList: [{ shortDescription: 'Big' }] }),
		makeConstruct('descriptor', 'Shape'),
		makeConstruct('association', 'Sending'),
		makeConstruct('domain', 'Post', {
			memberList: [
				{ referenceType: 'domainEntity', memberName: 'Sending', memberNamespace: 'Core', metaEdId: '8' },
				{ referenceType: 'descriptor', memberName: 'Shape' },
			],
		}),
		makeConstruct('subdomain', 'Stamps', { parentDomainName: 'Post' }),
	],
	codeValueListByDescriptorName: { Colour: [{ codeValue: 'Red ', description: 'Warm', sourceFileRelativePath: 'x.xml' }] },
});

checkEqual('no faults', model.faultList, []);
checkEqual('every edge', model.edgeTextList, [
	'edfi:root HAS_CLASS edfi:abstractEntity/Thing',
	'edfi:root HAS_CLASS edfi:domainEntitySubclass/Parcel',
	'edfi:root HAS_CLASS edfi:domainEntityExtension/Parcel',
	'edfi:root HAS_CLASS edfi:association/Sending',
	'edfi:root HAS_SUPPORT edfi:domain/Post',
	'edfi:root HAS_SUPPORT edfi:subdomain/Stamps',
	'edfi:domainEntitySubclass/Parcel HAS_PROPERTY edfi:property/domainEntitySubclass.Parcel.Fragile',
	'edfi:domainEntitySubclass/Parcel HAS_PROPERTY edfi:property/domainEntitySubclass.Parcel.Colour',
	'edfi:property/domainEntitySubclass.Parcel.Colour HAS_OPTION_SET edfi:descriptor/Colour',
	'edfi:domainEntitySubclass/Parcel HAS_PROPERTY edfi:property/domainEntitySubclass.Parcel.OtherThing',
	'edfi:property/domainEntitySubclass.Parcel.OtherThing REFERENCES edfi:abstractEntity/Thing',
	'edfi:domainEntitySubclass/Parcel SUBCLASS_OF edfi:abstractEntity/Thing',
	'edfi:domainEntityExtension/Parcel REFERENCES edfi:domainEntitySubclass/Parcel',
	'edfi:domain/Post REFERENCES edfi:association/Sending',
	'edfi:domain/Post REFERENCES edfi:descriptor/Shape',
	'edfi:subdomain/Stamps REFERENCES edfi:domain/Post',
	// No property uses these two. Being listed by a domain doesn't count.
	'edfi:root HAS_OPTION_SET edfi:enumeration/Size',
	'edfi:root HAS_OPTION_SET edfi:descriptor/Shape',
]);
checkEqual(
	'what a domain says of a member is on the edge',
	model.edgeList.find(({ toStableId, edgeProperties }) => toStableId === 'edfi:association/Sending' && edgeProperties).edgeProperties,
	{ componentKind: undefined, itemMetaEdId: '8', itemNamespaceQualifier: 'Core' },
);
checkEqual('a member listed as another type is reported', model.misnamedMemberList, [
	'Post lists the association Sending as domainEntity',
]);

// --------------------------------------------------
// THE NODES

const findNode = (wanted) =>
	model.nodeList.find(({ stableId, optionValueStableId }) => [stableId, optionValueStableId].includes(wanted));

const { carriedProperties: carriedByParcel, ...parcel } = findNode('edfi:domainEntitySubclass/Parcel');
checkEqual('a construct', parcel, {
	role: 'DmeClass',
	perStandardLabel: 'EdfiDomainEntitySubclass',
	stableId: 'edfi:domainEntitySubclass/Parcel',
	name: 'Parcel',
	description: 'A box.',
	structural: { parentId: 'edfi:root', path: 'Parcel', owningName: 'EdFi' },
	origin: 'core/Parcel.metaed, line 1',
});
checkEqual('what it carries', carriedByParcel, {
	constructType: 'domainEntitySubclass',
	sourceLineNumber: 1,
	sourceInputName: 'core',
	sourceFileRelativePath: 'core/Parcel.metaed',
	baseName: 'Thing',
	metaEdId: '7',
});
checkEqual(
	'merges are carried as text',
	findNode('edfi:property/domainEntitySubclass.Parcel.Colour').carriedProperties.mergeDirectives,
	'[{"sourcePropertyPath":"A","targetPropertyPath":"B"}]',
);

const red = findNode('edfi:value/Colour.Red');
checkEqual('a value keeps its space in the name only', [red.name, red.path], ['Red ', 'Colour.Red']);
checkEqual(
	'where each value comes from',
	['Colour.Red', 'Colour.Grey', 'Size.Big'].map((path) => findNode(`edfi:value/${path}`).carriedProperties.valueOrigin),
	['descriptorCodeValueXml', 'mapTypeItem', 'enumerationItem'],
);

// --------------------------------------------------
// FAULTS

const broken = build({
	constructList: [
		makeConstruct('domainEntity', 'Parcel', { propertyList: [{ propertyType: 'common', propertyName: 'Stamp' }] }),
		makeConstruct('domain', 'Post', { memberList: [{ referenceType: 'common', memberName: 'Stamp' }] }),
	],
	codeValueListByDescriptorName: { Shade: [{ codeValue: 'Dark', sourceFileRelativePath: 'x.xml' }] },
});
checkEqual('what is nowhere is named', broken.faultList, [
	'core/Parcel.metaed, line 1: Parcel refers to the common Stamp, which is nowhere in the model',
	'core/Post.metaed, line 1: Post refers to the common Stamp, which is nowhere in the model',
	'x.xml: the model has no descriptor Shade',
]);

finish();
