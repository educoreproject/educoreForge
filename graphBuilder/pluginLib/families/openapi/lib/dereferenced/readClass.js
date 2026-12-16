'use strict';

const joinFindings = require('../joinFindings');
const { compositionKeywordList } = require('./dereferencedKeywords.json');

const escapePointer = (segment) => segment.replace(/~/g, '~0').replace(/\//g, '~1');

// The schemas inside a class that aren't its properties, each with its place and the way the class uses it.
const listParts = ({ shape }) => [
	...compositionKeywordList.flatMap((keywordName) =>
		(shape[keywordName] || []).map((partShape, index) => ({
			shape: partShape,
			segmentList: [keywordName, `${index}`],
			link: { referenceConstruct: keywordName, locator: `/${keywordName}/${index}` },
			plainReader: 'branch',
		}))
	),
	...Object.keys(shape.definitions || {}).map((definitionName) => ({
		shape: shape.definitions[definitionName],
		segmentList: ['definitions', definitionName],
		link: { referenceConstruct: 'definitions', locator: `/definitions/${escapePointer(definitionName)}` },
		plainReader: 'definition',
	})),
	...(shape.items === undefined
		? []
		: [
				{
					shape: shape.items,
					segmentList: ['items'],
					link: { referenceConstruct: 'items', locator: '/items' },
					plainReader: 'items',
				},
			]),
];

// What a class says, without its properties. They are read one by one, by readProperty.js.
const makeReadClass = ({ recognizeShape, keywordReader }) => {
	const { readKeywords } = keywordReader;

	// --------------------------------------------------
	// A PART

	const readInlineClass = ({ shape, segmentList, link }) => [{ inlineClassList: [{ ...link, shape, segmentList }] }];

	const readPlainBranch = ({ shape, link, place }) => {
		const { carriedProperties, faultList } = joinFindings(readKeywords({ shape, position: 'branch', place }));
		const { referenceConstruct, locator } = link;
		return [{ faultList, branchList: [{ locator, construct: referenceConstruct, ...carriedProperties }] }];
	};

	const readPlainItems = ({ shape, place }) => [
		...readKeywords({ shape, position: 'items', place }),
		...(shape.enum === undefined ? [] : [{ faultList: [`${place}/enum: a class has no node to hang this on`] }]),
	];

	const plainReaderByName = { branch: readPlainBranch, definition: readInlineClass, items: readPlainItems };

	const readPart = ({ part, classPlace }) => {
		const place = `${classPlace}${part.link.locator}`;
		const { kind, component, fault } = recognizeShape({ shape: part.shape, place });
		const readerByKind = {
			fault: () => [{ faultList: [fault] }],
			component: () => [{ referenceList: [{ ...part.link, component, description: part.shape.description }] }],
			object: () => readInlineClass(part),
			plain: () => plainReaderByName[part.plainReader]({ ...part, place }),
		};
		return readerByKind[kind]();
	};

	// --------------------------------------------------
	// WHAT A CLASS REQUIRES

	// A class may require a property that it takes from a composition. No property node of its own can say so.
	const readRequired = ({ shape, place }) => {
		const strayNameList = (shape.required || []).filter((requiredName) => !(shape.properties || {})[requiredName]);
		if (strayNameList.length === 0) {
			return {};
		}
		return compositionKeywordList.some((keywordName) => shape[keywordName] !== undefined)
			? { carriedProperties: { requiredNamesFromComposition: JSON.stringify(strayNameList) } }
			: { faultList: strayNameList.map((strayName) => `${place}/required: ${strayName} is not one of its properties`) };
	};

	// --------------------------------------------------
	// THE CLASS

	return ({ shape, place }) => {
		const findings = joinFindings([
			...readKeywords({ shape, position: 'class', place }),
			...listParts({ shape }).flatMap((part) => readPart({ part, classPlace: place })),
			readRequired({ shape, place }),
		]);
		const { branchList, referenceList } = findings;
		const describedList = referenceList
			.filter(({ description }) => description !== undefined)
			.map(({ locator, description }) => ({ locator, description }));

		return joinFindings([
			findings,
			branchList.length > 0 ? { carriedProperties: { compositionBranches: JSON.stringify(branchList) } } : {},
			describedList.length > 0 ? { carriedProperties: { matchedSiteDescriptions: JSON.stringify(describedList) } } : {},
		]);
	};
};

module.exports = makeReadClass;
