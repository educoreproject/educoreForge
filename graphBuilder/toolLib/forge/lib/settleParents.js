'use strict';

const noCrossReferences = '[]';

// The one property that uses an option set, for each option set that has only one.
const findOnlyOwners = ({ nodeList, edgeList }) => {
	const propertyStableIdSet = new Set(nodeList.filter((node) => node.role === 'DmeProperty').map((node) => node.stableId));
	const ownersByOptionSet = new Map();
	edgeList
		.filter((edge) => edge.edgeType === 'HAS_OPTION_SET' && propertyStableIdSet.has(edge.fromStableId))
		.forEach((edge) => {
			const owners = ownersByOptionSet.get(edge.toStableId) || new Set();
			ownersByOptionSet.set(edge.toStableId, owners.add(edge.fromStableId));
		});
	return new Map([...ownersByOptionSet].filter(([, owners]) => owners.size === 1).map(([optionSet, [owner]]) => [optionSet, owner]));
};

// Steps up to the root. Null when the way up is broken or goes in a circle.
const makeDepthFinder = ({ parentByStableId, rootStableId }) => {
	const depthByStableId = new Map([[rootStableId, 0]]);

	return (stableId) => {
		const climbed = new Set();
		let current = stableId;
		while (current !== undefined && !depthByStableId.has(current) && !climbed.has(current)) {
			climbed.add(current);
			current = parentByStableId.get(current);
		}
		const isRooted = typeof depthByStableId.get(current) === 'number';
		[...climbed].reverse().forEach((climbedStableId, stepIndex) => {
			depthByStableId.set(climbedStableId, isRooted ? depthByStableId.get(current) + stepIndex + 1 : null);
		});
		return depthByStableId.get(stableId);
	};
};

// Gives every node its final parent and its depth. An option set that hangs on the root moves to the property that uses it,
// when there is exactly one.
const settleParents = ({ rootStableId, nodeList, edgeList }) => {
	const onlyOwnerByOptionSet = findOnlyOwners({ nodeList, edgeList });

	const settledParentOf = ({ stableId, role, propertyByName }) =>
		role === 'DmeOptionSet' && propertyByName.parentId === rootStableId && onlyOwnerByOptionSet.has(stableId)
			? onlyOwnerByOptionSet.get(stableId)
			: propertyByName.parentId;

	const parentByStableId = new Map(nodeList.map((node) => [node.stableId, settledParentOf(node)]));
	const findDepth = makeDepthFinder({ parentByStableId, rootStableId });

	return {
		faultList: nodeList
			.filter((node) => findDepth(node.stableId) === null)
			.map((node) => `${node.stableId}: its parents (first ${parentByStableId.get(node.stableId)}) don't lead to the root`),
		nodeList: nodeList.map((node) => {
			const parentId = parentByStableId.get(node.stableId);
			return {
				...node,
				propertyByName: {
					crossRefs: noCrossReferences,
					...node.propertyByName,
					...(parentId !== undefined && { parentId }),
					depth: findDepth(node.stableId),
				},
			};
		}),
	};
};

module.exports = { settleParents };
