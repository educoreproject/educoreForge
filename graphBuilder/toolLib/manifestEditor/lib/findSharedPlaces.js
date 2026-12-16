'use strict';

// Finds blocks that have the same place: two releases of one standard, or two bridges of one pair. Both
// may be in a manifest. The person is told, since it may not have been meant.

const { findPlace } = require('./findPlace');

// gives [{ place, schemaBlockRefId, subject }], with the blocks of one place together
const findSharedPlaces = ({ memberList }) => {
	const blockListByPlace = new Map();
	memberList.forEach(({ schemaBlockRefId, blockType, subject }) => {
		const { place } = findPlace({ blockType, subject });
		const blockList = blockListByPlace.get(place) || [];
		blockListByPlace.set(place, [...blockList, { place, schemaBlockRefId, subject }]);
	});
	return [...blockListByPlace.values()].filter((blockList) => blockList.length > 1).flat();
};

module.exports = { findSharedPlaces };
