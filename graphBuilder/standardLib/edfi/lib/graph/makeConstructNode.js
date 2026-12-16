'use strict';

// Makes the node of one construct, and its edge from the root.
//
// Everything the source says of a construct itself is carried. What has nodes or edges of its own
// is left out: its properties, options and members.
//
// An option set gets no edge from the root here: the properties that use it lead to it. The sets
// that no property uses get theirs at the end, in buildGraph.

const constructTypeFacts = require('./constructTypes.json');
const { stableIdOfConstruct, placeOf } = require('./constructIdentity');

const labelOfConstructType = (constructType) => `Edfi${constructType[0].toUpperCase()}${constructType.slice(1)}`;

const makeConstructNode = ({ construct, graphKit, vocabulary }) => {
	const { constructName, documentationText, propertyList, optionItemList, memberList, ...carriedProperties } = construct;
	const { constructType } = construct;
	const { role } = constructTypeFacts[constructType];
	const stableId = stableIdOfConstruct(construct);
	const origin = placeOf(construct);

	graphKit.makeNode({
		role,
		perStandardLabel: labelOfConstructType(constructType),
		stableId,
		name: constructName,
		description: documentationText,
		structural: { parentId: graphKit.rootStableId, path: constructName, owningName: 'EdFi' },
		carriedProperties,
		origin,
	});

	if (role !== 'DmeOptionSet') {
		graphKit.addEdge({
			edgeType: vocabulary.rootEdgeTypeFor({ role }),
			fromStableId: graphKit.rootStableId,
			toStableId: stableId,
			origin,
		});
	}
};

module.exports = { makeConstructNode };
