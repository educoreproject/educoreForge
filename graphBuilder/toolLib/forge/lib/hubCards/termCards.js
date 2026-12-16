'use strict';

const { termKindByRole } = require('./cardWords.json');

// One card for every term by itself. Gives the address of each term's card.
const makeTermCards = ({ base, cardMaker }) => {
	const { nodesByRole, readFact } = base;
	const { makeCard, slotEdgeType } = cardMaker;

	const makeTermCard = (node) => {
		const termIri = readFact(node, 'uri');
		const termName = readFact(node, 'name');
		return makeCard({
			tier: 'term',
			what: node.stableId,
			fieldByName: {
				name: termName,
				termIri,
				termName,
				termDefinition: readFact(node, 'definition'),
				termKind: termKindByRole[node.role],
				anchorUri: termIri,
			},
			linkList: [[slotEdgeType('TERM'), node.stableId]],
		});
	};

	return {
		termCardIdByStableId: new Map(
			Object.values(nodesByRole)
				.flat()
				.map((node) => [node.stableId, makeTermCard(node)])
		),
	};
};

module.exports = { makeTermCards };
