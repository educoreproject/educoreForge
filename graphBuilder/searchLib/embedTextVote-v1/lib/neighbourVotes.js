'use strict';

// What surrounds an element says what it is about. Its neighbours' hits name classes, and a card
// whose class or range most neighbours name gets one more vote.

const addTo = (listById, id, item) => {
	if (!listById.has(id)) {
		listById.set(id, []);
	}
	listById.get(id).push(item);
};

// --------------------------------------------------
// WHO THE NEIGHBOURS ARE

const readNeighbours = ({ block, neighbourVote }) => {
	const ownerPropertyName = neighbourVote.owner.property;
	const { edgeTypeList } = neighbourVote.referencedObject;
	const familyOf = ({ labels, propertyByName }) =>
		[propertyByName[ownerPropertyName], ...labels].join('\n');

	const siblingIdListByFamily = new Map();
	block.nodeByStableId.forEach((node) => addTo(siblingIdListByFamily, familyOf(node), node.stableId));

	const referencedIdListById = new Map();
	block.edgeList
		.filter(({ edgeType }) => edgeTypeList.includes(edgeType))
		.forEach(({ fromStableId, toStableId }) => addTo(referencedIdListById, fromStableId, toStableId));

	const neighboursOf = (elementStableId) => {
		const node = block.nodeByStableId.get(elementStableId);
		const siblingIdList = siblingIdListByFamily
			.get(familyOf(node))
			.filter((stableId) => stableId !== elementStableId);
		return {
			classNeighbourIdList: [node.propertyByName[ownerPropertyName], ...siblingIdList],
			rangeNeighbourIdList: referencedIdListById.get(elementStableId) || [],
		};
	};

	return { neighboursOf };
};

// --------------------------------------------------
// WHICH CLASSES A NEIGHBOUR NAMES

const makeClassNamer = ({ cardLinks, findHitsOfNode }) => {
	const classIdsByNodeId = new Map();

	const classesOfHolder = ({ stableId, role }) => {
		if (role === 'DmeClass') {
			return [stableId];
		}
		return role === 'DmeProperty'
			? cardLinks.cardsOfProperty(stableId).flatMap(cardLinks.classesOfCard)
			: [];
	};

	const classesNamedBy = (nodeId) => {
		if (!classIdsByNodeId.has(nodeId)) {
			const classIdList = findHitsOfNode(nodeId)
				.flat()
				.flatMap(({ holderList }) => holderList.flatMap(classesOfHolder));
			classIdsByNodeId.set(nodeId, new Set(classIdList));
		}
		return classIdsByNodeId.get(nodeId);
	};

	return { classesNamedBy };
};

const shareClasses = ({ neighbourIdList, classesNamedBy }) => {
	const countByClassId = new Map();
	neighbourIdList.forEach((neighbourId) =>
		classesNamedBy(neighbourId).forEach((classId) =>
			countByClassId.set(classId, (countByClassId.get(classId) || 0) + 1),
		),
	);
	const shareByClassId = new Map(
		[...countByClassId].map(([classId, count]) => [classId, count / neighbourIdList.length]),
	);
	return { shareByClassId, topShare: Math.max(0, ...shareByClassId.values()) };
};

// --------------------------------------------------
// THE VOTES

const addNeighbourVotes = ({ voteList, neighbours, cardLinks, classesNamedBy }) => {
	const { classNeighbourIdList, rangeNeighbourIdList } = neighbours;
	const classShares = shareClasses({ neighbourIdList: classNeighbourIdList, classesNamedBy });
	const rangeShares = shareClasses({ neighbourIdList: rangeNeighbourIdList, classesNamedBy });

	const shareOf = ({ nodeIdList, shares }) =>
		(nodeIdList.length === 1 && shares.shareByClassId.get(nodeIdList[0])) || 0;
	const voteFor = ({ share, shares }) => (share > 0 && share === shares.topShare ? 1 : 0);

	return voteList.map((vote) => {
		const classShare = shareOf({
			nodeIdList: cardLinks.classesOfCard(vote.cardId),
			shares: classShares,
		});
		const rangeShare = shareOf({
			nodeIdList: cardLinks.rangesOfCard(vote.cardId),
			shares: rangeShares,
		});
		return {
			...vote,
			votes:
				vote.votes +
				voteFor({ share: classShare, shares: classShares }) +
				voteFor({ share: rangeShare, shares: rangeShares }),
			neighbourShare: classShare + rangeShare,
		};
	});
};

module.exports = { readNeighbours, makeClassNamer, addNeighbourVotes };
