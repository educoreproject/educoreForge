'use strict';

// Votes for cards. Each of an element's texts gives one vote to every card that its hits lead to.
// A card that no hit reached by its property isn't a candidate.

const countCardVotes = ({ hitListByText, cardLinks }) => {
	const { cardsOfProperty, cardsOfClass, cardsOfRange } = cardLinks;
	const tallyByCardId = new Map();

	const noteHit = ({ cardId, score, isByProperty, votedCardIds }) => {
		const tally = tallyByCardId.get(cardId) || { votes: 0, bestHitScore: score, isByProperty: false };
		tally.bestHitScore = Math.max(tally.bestHitScore, score);
		tally.isByProperty = tally.isByProperty || isByProperty;
		if (!votedCardIds.has(cardId)) {
			votedCardIds.add(cardId);
			tally.votes += 1;
		}
		tallyByCardId.set(cardId, tally);
	};

	hitListByText.forEach((hitList) => {
		const votedCardIds = new Set();
		hitList.forEach(({ score, holderList }) => {
			holderList.forEach(({ stableId }) => {
				cardsOfProperty(stableId).forEach((cardId) =>
					noteHit({ cardId, score, isByProperty: true, votedCardIds }),
				);
				[...cardsOfClass(stableId), ...cardsOfRange(stableId)].forEach((cardId) =>
					noteHit({ cardId, score, isByProperty: false, votedCardIds }),
				);
			});
		});
	});

	return [...tallyByCardId]
		.filter(([, { isByProperty }]) => isByProperty)
		.map(([cardId, { votes, bestHitScore }]) => ({ cardId, votes, bestHitScore }));
};

module.exports = { countCardVotes };
