'use strict';

// Which HubReference cards lead to which property, class and range, and back.

const hubDefinitionRole = 'HubDefinition';

const addTo = (listById, id, item) => {
	if (!listById.has(id)) {
		listById.set(id, []);
	}
	listById.get(id).push(item);
};

const findHubName = ({ targetBlock }) => {
	const hubDefinition = [...targetBlock.nodeByStableId.values()].find(({ labels }) =>
		labels.includes(hubDefinitionRole),
	);
	return hubDefinition.propertyByName.hubName.toUpperCase();
};

const readPropertyCards = ({ targetBlock }) =>
	[...targetBlock.nodeByStableId.values()].filter(
		({ propertyByName }) => propertyByName.referenceTier === 'property',
	);

const readCardLinks = ({ targetBlock }) => {
	const hubName = findHubName({ targetBlock });
	const cardList = readPropertyCards({ targetBlock });
	const cardIds = new Set(cardList.map(({ stableId }) => stableId));

	const makeSlot = () => ({ cardIdListByNodeId: new Map(), nodeIdListByCardId: new Map() });
	const slots = { property: makeSlot(), domain: makeSlot(), range: makeSlot() };
	const slotByEdgeType = {
		[`HAS_${hubName}_PROPERTY`]: slots.property,
		[`HAS_${hubName}_DOMAIN`]: slots.domain,
		[`HAS_${hubName}_RANGE`]: slots.range,
	};

	targetBlock.edgeList.forEach(({ edgeType, fromStableId, toStableId }) => {
		const slot = slotByEdgeType[edgeType];
		if (slot && cardIds.has(fromStableId)) {
			addTo(slot.cardIdListByNodeId, toStableId, fromStableId);
			addTo(slot.nodeIdListByCardId, fromStableId, toStableId);
		}
	});

	const listFrom = (listById) => (id) => listById.get(id) || [];
	return {
		cardList,
		cardsOfProperty: listFrom(slots.property.cardIdListByNodeId),
		cardsOfClass: listFrom(slots.domain.cardIdListByNodeId),
		cardsOfRange: listFrom(slots.range.cardIdListByNodeId),
		classesOfCard: listFrom(slots.domain.nodeIdListByCardId),
		rangesOfCard: listFrom(slots.range.nodeIdListByCardId),
	};
};

module.exports = { readCardLinks };
