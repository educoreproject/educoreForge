'use strict';

const { findHubFaults } = require('./findHubFaults');
const { indexBase } = require('./indexBase');
const { makeCardMaker } = require('./makeCard');
const { makeTermCards } = require('./termCards');
const { makePropertyCards } = require('./propertyCards');
const { makeQualifiedCards } = require('./qualifiedCards');
const { makeHubDefinition, hubStableIdFor } = require('./hubDefinition');

const countByTier = (cardList) =>
	cardList.reduce((countSoFar, { propertyByName: { referenceTier } }) => {
		countSoFar[referenceTier] = (countSoFar[referenceTier] || 0) + 1;
		return countSoFar;
	}, {});

// Adds the cards that other standards can be linked to. A standard without hubFacts passes unchanged.
const makeHubCards = ({ hubFacts, standardFacts, versionFacts, rootStableId, nodeList, edgeList }) => {
	if (!hubFacts) {
		return { faultList: [], hubCardCountByTier: {}, skippedProperties: [], unmatchedTypeProperties: [] };
	}
	const hubVersion = versionFacts.version;
	const hubFaultList = findHubFaults({ hubFacts, hubVersion, standardFacts });
	if (hubFaultList.length > 0) {
		return { faultList: hubFaultList };
	}

	const base = indexBase({ nodeList, edgeList, hubFacts });
	const cardMaker = makeCardMaker({ hubFacts, hubVersion, hubStableId: hubStableIdFor(hubFacts), standardFacts });

	const { termCardIdByStableId } = makeTermCards({ base, cardMaker });
	const { makePropertyCard, findRange, skippedProperties } = makePropertyCards({ base, cardMaker, hubFacts, termCardIdByStableId });
	const { unmatchedTypeProperties } = makeQualifiedCards({ base, hubFacts, makePropertyCard, findRange });
	const rootNode = nodeList.find(({ stableId }) => stableId === rootStableId);
	const hubNode = makeHubDefinition({ hubFacts, hubVersion, standardFacts, rootNode });

	const cardList = [...cardMaker.nodeByStableId.values()];
	return {
		faultList: [...base.faultList, ...cardMaker.faultList],
		nodeList: [...nodeList, ...cardList, hubNode],
		edgeList: [...edgeList, ...cardMaker.edgeList],
		hubCardCountByTier: countByTier(cardList),
		skippedProperties,
		unmatchedTypeProperties,
	};
};

module.exports = { makeHubCards };
