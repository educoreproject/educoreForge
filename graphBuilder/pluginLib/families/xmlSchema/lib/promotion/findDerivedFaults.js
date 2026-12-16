'use strict';

// Some properties repeat what the graph says elsewhere. Each must still say the same.

const { attributeOf, splitName } = require('../readNames');

// The texts of the node's own annotations, as its structure list has them.
const findOwnDescription = ({ node, entryList }) => {
	const isOwnText = ({ construct, locator }) =>
		construct === 'documentation' &&
		locator.startsWith(`${node.locator}/`) &&
		/^annotation\[\d+\]\/documentation\[\d+\]$/.test(locator.slice(node.locator.length + 1));
	const textList = entryList
		.filter(isOwnText)
		.map(({ documentationText }) => documentationText)
		.filter((text) => text.trim() !== '');
	return node.construct !== 'schema' && textList.length > 0 ? textList.join('\n') : undefined;
};

const sortCodes = (codeList) => (codeList.length > 0 ? JSON.stringify([...codeList].sort()) : undefined);

const makeFindDerivedFaults = ({ nodeByStableId, edgeList }) => {
	const targetsByTypeAndSource = Map.groupBy(edgeList, ({ edgeType, fromStableId }) => `${edgeType} ${fromStableId}`);
	const findTargets = ({ edgeType, stableId }) =>
		(targetsByTypeAndSource.get(`${edgeType} ${stableId}`) || []).map(({ toStableId }) => nodeByStableId.get(toStableId));

	const listCodes = ({ stableId }) =>
		findTargets({ edgeType: 'HAS_OPTION_SET', stableId })
			.flatMap((optionSet) => findTargets({ edgeType: 'HAS_VALUE', stableId: optionSet.stableId }))
			.map(({ propertyByName }) => propertyByName.name);

	const describeField = ({ stableId, propertyByName }) => {
		const owner = nodeByStableId.get(propertyByName.parentId);
		return {
			contextText: propertyByName.path,
			optionValueNameList: sortCodes(listCodes({ stableId })),
			owningTypeDescription: owner?.role === 'DmeClass' ? owner.propertyByName.description : undefined,
		};
	};

	return ({ record }) => {
		const { stableId, node } = record;
		const graphNode = nodeByStableId.get(stableId);
		const { optionValueNameList, ...propertyByName } = graphNode.propertyByName;
		const found = { ...propertyByName, optionValueNameList: sortCodes(JSON.parse(optionValueNameList || '[]')) };

		const writtenReference = attributeOf(node, 'ref');
		const expected = {
			description: findOwnDescription(record),
			contextText: undefined,
			optionValueNameList: undefined,
			owningTypeDescription: undefined,
			...(record.role === 'DmeProperty' && describeField(graphNode)),
			...(writtenReference && { name: splitName(writtenReference).localName }),
		};
		return Object.keys(expected)
			.filter((propertyName) => found[propertyName] !== expected[propertyName])
			.map(
				(propertyName) =>
					`${stableId}: its ${propertyName} is ${JSON.stringify(found[propertyName])} and not ${JSON.stringify(expected[propertyName])}`,
			);
	};
};

module.exports = makeFindDerivedFaults;
