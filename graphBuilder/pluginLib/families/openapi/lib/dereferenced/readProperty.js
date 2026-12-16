'use strict';

const joinFindings = require('../joinFindings');

// What one property's shape says, and the component or the class of its own that it, or its list, is made of.
const makeReadProperty = ({ recognizeShape, keywordReader, readOptionList }) => {
	const { readKeywords, readDescription } = keywordReader;

	const readPlainItems = ({ shape, place }) => [
		...readKeywords({ shape, position: 'items', place }),
		readOptionList({ shape, place, enumLocator: '/items/enum' }),
	];

	const readItems = ({ shape, place }) => {
		const { kind, component, fault } = recognizeShape({ shape, place });
		const link = { referenceConstruct: 'inlineItems', locator: '/items' };
		const readerByKind = {
			fault: () => [{ faultList: [fault] }],
			component: () => [
				...readDescription({ shape, position: 'items', place }),
				{ referenceList: [{ ...link, component }] },
			],
			object: () => [{ inlineClassList: [{ ...link, shape, segmentList: ['items'] }] }],
			plain: () => readPlainItems({ shape, place }),
		};
		return readerByKind[kind]();
	};

	const readPlainProperty = ({ shape, place }) => [
		...readKeywords({ shape, position: 'property', place }),
		readOptionList({ shape, place, enumLocator: '/enum' }),
		...(shape.items === undefined ? [] : readItems({ shape: shape.items, place: `${place}/items` })),
	];

	return ({ shape, place }) => {
		const { kind, component, fault } = recognizeShape({ shape, place });
		const readerByKind = {
			fault: () => [{ faultList: [fault] }],
			component: () => [
				...readDescription({ shape, position: 'property', place }),
				{ referenceList: [{ referenceConstruct: 'inline', locator: '', component }] },
			],
			// The description is the property's, so the class goes without.
			object: () => {
				const { description, ...classShape } = shape;
				return [
					...readDescription({ shape, position: 'property', place }),
					{
						inlineClassList: [
							{ referenceConstruct: 'inlineObject', locator: '', shape: classShape, segmentList: ['inline'] },
						],
					},
				];
			},
			plain: () => readPlainProperty({ shape, place }),
		};
		return joinFindings(readerByKind[kind]());
	};
};

module.exports = makeReadProperty;
