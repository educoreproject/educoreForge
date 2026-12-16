'use strict';

const { assembleNode, assembleEdge } = require('../assembleNode');
const { signCard, versionSegmentByRule } = require('./cardName');
const { fieldList } = require('./hubCard.fields.json');

const role = 'HubReference';
const labelList = [role];

// These the tool gives every node, from the card's own address or its vector.
const givenToEveryNodeList = ['_source', 'role', 'embedding', 'embeddingModelVersion'];

const neededFieldsOf = (tier) =>
	fieldList
		.filter(({ fieldName, tierList, presence }) => presence === 'always' && tierList.includes(tier) && !givenToEveryNodeList.includes(fieldName))
		.map(({ fieldName }) => fieldName);
const neededFieldsByTier = { term: neededFieldsOf('term'), property: neededFieldsOf('property'), value: neededFieldsOf('value') };

// An empty list says nothing, but for qualifierKeys, which says that there is no qualifier.
const isSaid = ([fieldName, fact]) => fact !== undefined && (!Array.isArray(fact) || fact.length > 0 || fieldName === 'qualifierKeys');

const makeEmbedText = ({ template, fieldByName }) =>
	template
		.flat()
		.flatMap((fieldName) => (fieldByName[fieldName] === undefined ? [] : fieldByName[fieldName]))
		.join(' · ')
		.replace(/\s+/g, ' ')
		.trim();

// Makes the cards of one hub and keeps them. A card that lacks something becomes a fault.
const makeCardMaker = ({ hubFacts, hubVersion, hubStableId, standardFacts }) => {
	const { hubName, hubNamespace, hubVersionSegment, embedTextTemplateByTier } = hubFacts;
	const addressStart = `${hubNamespace}${versionSegmentByRule[hubVersionSegment](hubVersion)}/`;
	const nodeByStableId = new Map();
	const edgeList = [];
	const faultList = [];

	const slotEdgeType = (slotName) => `HAS_${hubName}_${slotName}`;

	// what: how a fault names the card. linkList: [edgeType, stableId] of all that the card points to, but for the hub.
	const makeCard = ({ tier, what, fieldByName, rangeInName, linkList }) => {
		const { qualifierKeys = [] } = fieldByName;
		const addressSignature = signCard({
			tier,
			partByName: { ...fieldByName, hubName, hubVersion, range: rangeInName, qualifierKeys: [...qualifierKeys].sort().join(',') },
		});
		const stableId = `${addressStart}${addressSignature}`;
		const propertyByName = Object.fromEntries(
			Object.entries({
				...fieldByName,
				hubName,
				hubVersion,
				referenceTier: tier,
				addressSignature,
				uri: stableId,
				embedText: makeEmbedText({ template: embedTextTemplateByTier[tier], fieldByName }),
				embedSourceProperty: 'embedText',
			}).filter(isSaid)
		);

		const missingList = neededFieldsByTier[tier].filter((fieldName) => propertyByName[fieldName] === undefined);
		faultList.push(
			...(missingList.length > 0 ? [`the ${tier} card of ${what} has no ${missingList.join(', ')}`] : []),
			...(nodeByStableId.has(stableId) ? [`the ${tier} card of ${what} has the address of another card`] : [])
		);

		nodeByStableId.set(stableId, assembleNode({ standardFacts, role, labelList, stableId, propertyByName }));
		[...linkList, ['IN_HUB', hubStableId]].forEach(([edgeType, toStableId]) =>
			edgeList.push(assembleEdge({ standardFacts, edgeType, fromStableId: stableId, toStableId }))
		);
		return stableId;
	};

	return { makeCard, slotEdgeType, noteFault: (fault) => faultList.push(fault), nodeByStableId, edgeList, faultList };
};

module.exports = { makeCardMaker };
