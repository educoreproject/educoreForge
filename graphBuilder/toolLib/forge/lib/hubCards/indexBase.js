'use strict';

const { termKindByRole, rangeLocatorList, notRangeLocatorList } = require('./cardWords.json');

const addTo = ({ listByStableId, stableId, node }) => {
	const list = listByStableId.get(stableId) || [];
	if (!list.includes(node)) {
		list.push(node);
	}
	listByStableId.set(stableId, list);
};

// What the cards are made from: the standard's nodes by role, and what each is tied to.
const indexBase = ({ nodeList, edgeList, hubFacts }) => {
	const { baseFieldNames } = hubFacts;
	const nodeByStableId = new Map(nodeList.map((node) => [node.stableId, node]));
	const nodesByRole = Object.fromEntries(Object.keys(termKindByRole).map((role) => [role, []]));
	nodeList.filter(({ role }) => nodesByRole[role]).forEach((node) => nodesByRole[node.role].push(node));

	// --------------------------------------------------
	// READ A FACT: each standard keeps it under a name of its own

	const readList = (node, factName) =>
		[node.propertyByName[baseFieldNames[factName]]].flat().filter((fact) => fact !== undefined && fact !== '');
	const readFact = (node, factName) => readList(node, factName)[0];

	// --------------------------------------------------
	// WHAT IS TIED TO WHAT

	const classesByProperty = new Map();
	const propertiesByClass = new Map();
	const optionSetsByProperty = new Map();
	const valuesByOptionSet = new Map();
	const rangeClassesByProperty = new Map();
	const faultList = [];

	const noteReference = ({ edge, from, to }) => {
		const { locator } = edge.propertyByName;
		if (locator === undefined || rangeLocatorList.includes(locator)) {
			addTo({ listByStableId: rangeClassesByProperty, stableId: from.stableId, node: to });
			return;
		}
		if (!notRangeLocatorList.includes(locator)) {
			faultList.push(`the edge ${from.stableId} REFERENCES ${to.stableId}: is the locator ${locator} a range? cardWords.json doesn't say`);
		}
	};

	const noteEdgeByType = {
		HAS_PROPERTY: ({ from, to }) => {
			if (from.role === 'DmeClass') {
				addTo({ listByStableId: classesByProperty, stableId: to.stableId, node: from });
				addTo({ listByStableId: propertiesByClass, stableId: from.stableId, node: to });
			}
		},
		HAS_OPTION_SET: ({ from, to }) => addTo({ listByStableId: optionSetsByProperty, stableId: from.stableId, node: to }),
		HAS_VALUE: ({ from, to }) => addTo({ listByStableId: valuesByOptionSet, stableId: from.stableId, node: to }),
		REFERENCES: ({ edge, from, to }) => {
			if (to.role === 'DmeClass') {
				noteReference({ edge, from, to });
			}
		},
	};
	edgeList
		.filter(({ edgeType }) => noteEdgeByType[edgeType])
		.forEach((edge) =>
			noteEdgeByType[edge.edgeType]({
				edge,
				from: nodeByStableId.get(edge.fromStableId),
				to: nodeByStableId.get(edge.toStableId),
			})
		);

	const listOf = (listByStableId) => (node) => listByStableId.get(node.stableId) || [];

	return {
		faultList,
		nodesByRole,
		readFact,
		readList,
		classById: new Map(nodesByRole.DmeClass.map((node) => [readFact(node, 'domainId'), node])),
		classesOfProperty: listOf(classesByProperty),
		propertiesOfClass: listOf(propertiesByClass),
		optionSetsOfProperty: listOf(optionSetsByProperty),
		valuesOfOptionSet: listOf(valuesByOptionSet),
		rangeClassesOfProperty: listOf(rangeClassesByProperty),
	};
};

module.exports = { indexBase };
