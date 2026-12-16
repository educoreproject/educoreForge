'use strict';

const { parseMetaEd } = require('../lib/metaEd/parseMetaEd');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const parse = (text) => parseMetaEd({ text, sourceFileName: 'typed.metaed' });

// --------------------------------------------------
// AN ENTITY WITH ONE OF MOST THINGS

checkEqual(
	'an entity',
	parse(`// a remark
Domain Entity Parcel [12]
  deprecated "Use Box."
  documentation "A ""wrapped"" thing,
on two lines."
  allow primary key updates
  string ParcelName [12-1]
    documentation "Its name."
    is part of identity
    min length 1
    max length 60
  decimal Weight
    documentation inherited
    is optional
    total digits 5
    decimal places 2
    min value -1.5
    max value 10
  integer Stamps
    documentation "How many."
    is required collection
    role name Postage shorten to Post
    min value -3
    max value big
  shared string Core.URI named TrackingURI
    documentation "Where to look."
    renames identity property Address
    is queryable field
  domain entity Post.Depot
    documentation "Where it is."
    is optional collection
    potentially logical
    is weak
    merge Depot.Town with Street.Town
    merge Depot with Street
`),
	{
		fault: '',
		constructList: [
			{
				constructType: 'domainEntity',
				constructName: 'Parcel',
				sourceLineNumber: 2,
				metaEdId: '12',
				deprecatedText: 'Use Box.',
				documentationText: 'A "wrapped" thing,\non two lines.',
				allowPrimaryKeyUpdates: true,
				propertyList: [
					{
						propertyType: 'string',
						sourceLineNumber: 7,
						propertyName: 'ParcelName',
						metaEdId: '12-1',
						documentationText: 'Its name.',
						annotationKind: 'identity',
						minLength: 1,
						maxLength: 60,
					},
					{
						propertyType: 'decimal',
						sourceLineNumber: 12,
						propertyName: 'Weight',
						documentationInherited: true,
						annotationKind: 'optional',
						totalDigits: 5,
						decimalPlaces: 2,
						minValueDecimal: '-1.5',
						maxValueDecimal: '10',
					},
					{
						propertyType: 'integer',
						sourceLineNumber: 19,
						propertyName: 'Stamps',
						documentationText: 'How many.',
						annotationKind: 'requiredCollection',
						roleNameName: 'Postage',
						shortenToName: 'Post',
						minValue: '-3',
						maxValue: 'big',
					},
					{
						propertyType: 'sharedString',
						sourceLineNumber: 25,
						sharedTypeNamespace: 'Core',
						sharedTypeName: 'URI',
						sharedPropertyName: 'TrackingURI',
						documentationText: 'Where to look.',
						annotationKind: 'identityRename',
						renamesIdentityPropertyName: 'Address',
						isQueryableField: true,
					},
					{
						propertyType: 'domainEntity',
						sourceLineNumber: 29,
						propertyNamespace: 'Post',
						propertyName: 'Depot',
						documentationText: 'Where it is.',
						annotationKind: 'optionalCollection',
						potentiallyLogical: true,
						isWeakReference: true,
						mergeDirectiveList: [
							{ sourcePropertyPath: 'Depot.Town', targetPropertyPath: 'Street.Town' },
							{ sourcePropertyPath: 'Depot', targetPropertyPath: 'Street' },
						],
					},
				],
			},
		],
	},
);

// --------------------------------------------------
// THE THREE FORMS OF A CONSTRUCT

const flag = 'bool Fragile documentation "Breaks." is required';
const flagProperty = {
	propertyType: 'boolean',
	sourceLineNumber: 1,
	propertyName: 'Fragile',
	documentationText: 'Breaks.',
	annotationKind: 'required',
};

checkEqual('additions', parse(`Common Core.Box additions ${flag}`).constructList, [
	{
		constructType: 'commonExtension',
		constructName: 'Box',
		sourceLineNumber: 1,
		extendeeName: 'Box',
		extendeeNamespace: 'Core',
		propertyList: [flagProperty],
	},
]);

checkEqual('based on', parse(`Association Gift based on Core.Parcel documentation "Free." ${flag}`).constructList, [
	{
		constructType: 'associationSubclass',
		constructName: 'Gift',
		sourceLineNumber: 1,
		baseNamespace: 'Core',
		baseName: 'Parcel',
		documentationText: 'Free.',
		propertyList: [flagProperty],
	},
]);

checkEqual(
	'an association: its two entities are its first properties',
	parse(`Association Sending documentation "Who sends what."
		domain entity Person documentation "Who." role name Sender
		domain entity Parcel documentation "What." ${flag}`).constructList[0].propertyList,
	[
		{ propertyType: 'definingDomainEntity', propertyName: 'Person', documentationText: 'Who.', roleNameName: 'Sender' },
		{ propertyType: 'definingDomainEntity', propertyName: 'Parcel', documentationText: 'What.' },
		{ ...flagProperty, sourceLineNumber: 3 },
	],
);

// --------------------------------------------------
// LISTS OF OPTIONS AND OF MEMBERS, AND TWO CONSTRUCTS IN ONE TEXT

checkEqual(
	'a descriptor and an interchange',
	parse(`Descriptor Colour documentation "Its colour."
	with optional map type documentation "Some." item "Red" [7] item "Blue" documentation "Like the sky."
Interchange Post documentation "All." use case documentation "Daily."
	domain entity Parcel [8]
	association identity Core.Sending`).constructList,
	[
		{
			constructType: 'descriptor',
			constructName: 'Colour',
			sourceLineNumber: 1,
			documentationText: 'Its colour.',
			propertyList: [],
			mapTypeRequired: false,
			mapTypeDocumentationText: 'Some.',
			optionItemList: [
				{ shortDescription: 'Red', metaEdId: '7' },
				{ shortDescription: 'Blue', documentationText: 'Like the sky.' },
			],
		},
		{
			constructType: 'interchange',
			constructName: 'Post',
			sourceLineNumber: 3,
			documentationText: 'All.',
			useCaseDocumentationText: 'Daily.',
			memberList: [
				{ componentKind: 'element', referenceType: 'domainEntity', memberName: 'Parcel', metaEdId: '8' },
				{ componentKind: 'identityTemplate', referenceType: 'association', memberNamespace: 'Core', memberName: 'Sending' },
			],
		},
	],
);

checkEqual(
	'a subdomain',
	parse('Subdomain Stamps of Post documentation "Small." common Stamp position 2').constructList,
	[
		{
			constructType: 'subdomain',
			constructName: 'Stamps',
			sourceLineNumber: 1,
			parentDomainName: 'Post',
			documentationText: 'Small.',
			memberList: [{ referenceType: 'common', memberName: 'Stamp' }],
			subdomainPosition: 2,
		},
	],
);

// --------------------------------------------------
// WHAT DOESN'T FIT IS NAMED

const faultCaseList = [
	['an unknown word', 'Choice Box\n  colour', 'typed.metaed, line 2: no MetaEd word starts with colour'],
	['an open text', 'Choice Box documentation "never closed', 'line 1: no MetaEd word starts with "never closed'],
	['no construct', '"text"', 'expected the start of a construct'],
	['an empty file', '// nothing', 'typed.metaed: expected the start of a construct, such as Domain Entity, but the file ends'],
	['a missing documentation', `Choice Box\n${flag}`, 'line 2: expected DOCUMENTATION, but found BOOLEAN bool'],
	['no property', 'Choice Box documentation "x"', 'expected at least one property'],
	['no annotation', 'Choice Box documentation "x" bool Fragile documentation "y"', 'expected what the property is'],
	['a string without its length', 'Choice Box documentation "x" string A documentation "y" is required', 'expected MAX_LENGTH'],
	['a namespace without additions', `Choice Core.Box documentation "x" ${flag}`, 'expected additions after Core.Box'],
	['a word left over', `Choice Box documentation "x" ${flag} is weak`, 'found IS_WEAK_REFERENCE is weak'],
];
faultCaseList.forEach(([what, text, expectedFault]) => checkIncludes(what, parse(text).fault, expectedFault));

finish();
