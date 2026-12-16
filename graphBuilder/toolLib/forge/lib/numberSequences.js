'use strict';

// Writes its place on each member of a list whose order matters.
const numberSequences = ({ nodeList, sequenceGroups }) => {
	const stableIdSet = new Set(nodeList.map((node) => node.stableId));
	const orderByStableId = new Map();
	const faultList = [];

	Object.entries(sequenceGroups).forEach(([groupName, { members, orderSemantics }]) => {
		members.forEach((stableId, sequenceOrdinal) => {
			if (!stableIdSet.has(stableId)) {
				faultList.push(`the ordered list ${groupName} names ${stableId}, which was never made`);
			}
			orderByStableId.set(stableId, { sequenceOrdinal, siblingCount: members.length, orderSemantics });
		});
	});

	return {
		faultList,
		nodeList: nodeList.map((node) =>
			orderByStableId.has(node.stableId)
				? { ...node, propertyByName: { ...node.propertyByName, ...orderByStableId.get(node.stableId) } }
				: node
		),
	};
};

module.exports = { numberSequences };
