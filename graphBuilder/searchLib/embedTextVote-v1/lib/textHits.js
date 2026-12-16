'use strict';

// Every name and description has a text node of its own. This finds, for a text of the source, the
// nearest texts of the target, and the target nodes that have them.

const { findNearest } = require('../../shared/vectorIndex');

const searchedRoleList = ['DmeProperty', 'DmeClass', 'DmeOptionSet'];

const addTo = (listById, id, item) => {
	if (!listById.has(id)) {
		listById.set(id, []);
	}
	listById.get(id).push(item);
};

const readTexts = ({ block }) => {
	const textIdListByHolderId = new Map();
	const holderIdListByTextId = new Map();
	block.edgeList
		.filter(({ edgeType }) => edgeType === 'EMBEDS_TEXT_OF')
		.forEach(({ fromStableId: textId, toStableId: holderId }) => {
			addTo(textIdListByHolderId, holderId, textId);
			addTo(holderIdListByTextId, textId, holderId);
		});
	return { textIdListByHolderId, holderIdListByTextId };
};

// The texts of the target that belong to a property, a class or an option set.
const readSearchedTexts = ({ block }) => {
	const holderListByTextId = new Map();
	readTexts({ block }).holderIdListByTextId.forEach((holderIdList, textId) => {
		const holderList = holderIdList
			.map((holderId) => block.nodeByStableId.get(holderId))
			.filter(({ role }) => searchedRoleList.includes(role))
			.map(({ stableId, role }) => ({ stableId, role }));
		if (holderList.length > 0) {
			holderListByTextId.set(textId, holderList);
		}
	});
	return holderListByTextId;
};

// findHits(textId) gives [{ score, holderList }], the best first. Each text is looked for once.
const makeHitFinder = ({
	sourceVectorByTextId,
	targetVectorByTextId,
	holderListByTextId,
	hitsPerText,
	minScore,
}) => {
	const hitListByTextId = new Map();

	const findHits = (textId) => {
		if (!hitListByTextId.has(textId)) {
			const nearestList = findNearest({
				vector: sourceVectorByTextId.get(textId),
				vectorByStableId: targetVectorByTextId,
				limit: hitsPerText,
				minScore,
			});
			const hitList = nearestList.map(({ stableId, score }) => ({
				score,
				holderList: holderListByTextId.get(stableId),
			}));
			hitListByTextId.set(textId, hitList);
		}
		return hitListByTextId.get(textId);
	};

	return { findHits };
};

module.exports = { readTexts, readSearchedTexts, makeHitFinder };
