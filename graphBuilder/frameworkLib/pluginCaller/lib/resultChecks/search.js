'use strict';

// What a search promises beyond the fields of its results: a list for every element asked about, of
// cards that are in the target block, none of them twice.

const { findRepeated } = require('./lib/findRepeated');

const checkCards = ({ stableId, cardStableIdList, targetBlock }) => {
	if (!Array.isArray(cardStableIdList)) {
		return [`${stableId} was asked about, and has no list`];
	}
	return [
		...findRepeated(cardStableIdList).map((card) => `${stableId} has the card ${card} twice`),
		...cardStableIdList
			.filter((card) => !targetBlock.nodeByStableId.has(card))
			.map((card) => `${stableId} has the card ${card}, which is not in the target block`),
	];
};

const findCandidates = ({ request: { elementStableIdList, targetBlock }, result: { candidateListByStableId } }) =>
	elementStableIdList.flatMap((stableId) =>
		checkCards({ stableId, cardStableIdList: candidateListByStableId[stableId], targetBlock }),
	);

module.exports = { findCandidates };
