'use strict';

// A block's edges of some types, in order of from ID, type, to ID.

const compareText = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

const readLinks = ({ block, edgeTypeList }) => {
	const edgeList = block.edgeList
		.filter((edge) => edgeTypeList.includes(edge.edgeType))
		.sort(
			(left, right) =>
				compareText(left.fromStableId, right.fromStableId) ||
				compareText(left.edgeType, right.edgeType) ||
				compareText(left.toStableId, right.toStableId),
		);

	return { edgeList };
};

module.exports = readLinks;
