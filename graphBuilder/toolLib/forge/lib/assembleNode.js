'use strict';

const { valueInMemory } = require('../../../frameworkLib/validators/lib/propertyValue');

const commonLabelList = ['ForgedNode', 'StandardBase'];

// What has no value is left out. A list of one takes the shape it will have when it comes back from a block.
const cleanProperties = (propertyByName) =>
	Object.fromEntries(
		Object.entries(propertyByName)
			.filter(([, propertyValue]) => propertyValue !== undefined)
			.map(([propertyName, propertyValue]) => [
				propertyName,
				Array.isArray(propertyValue) ? valueInMemory({ propertyName, valueList: propertyValue }) : propertyValue,
			])
	);

// One node of a base block, in the shape of inHand.md.
const assembleNode = ({ standardFacts, role, labelList, stableId, propertyByName }) => ({
	stableId,
	sourceName: standardFacts.standardSource,
	role,
	labels: [...new Set([...commonLabelList, ...labelList])].sort(),
	propertyByName: cleanProperties({ ...propertyByName, [standardFacts.stableUriPropertyName]: stableId }),
});

const assembleEdge = ({ standardFacts, edgeType, fromStableId, toStableId, edgeProperties }) => ({
	edgeType,
	fromStableId,
	toStableId,
	fromSourceName: standardFacts.standardSource,
	toSourceName: standardFacts.standardSource,
	propertyByName: cleanProperties({ provenanceTier: 'structural', ...edgeProperties }),
});

module.exports = { assembleNode, assembleEdge };
