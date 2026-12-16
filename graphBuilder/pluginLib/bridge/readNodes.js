'use strict';

// A block's nodes, in order of stableId: all, or those with a label, a role or a listed ID.

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

const readNodes = ({ block, label, roleList, stableIdList }) => {
	const startingList = stableIdList
		? stableIdList.filter((stableId) => block.nodeByStableId.has(stableId)).map((stableId) => block.nodeByStableId.get(stableId))
		: [...block.nodeByStableId.values()];

	const nodeList = startingList
		.filter((node) => !label || node.labels.includes(label))
		.filter((node) => !roleList || roleList.includes(node.role))
		.sort((left, right) => compareText(left.stableId, right.stableId));

	return { nodeList };
};

module.exports = readNodes;
