'use strict';

const { assembleNode } = require('../assembleNode');
const { cardStructureVersion, cardNameFieldOrder, termCardNameFieldOrder, fieldList } = require('./hubCard.fields.json');

const role = 'HubDefinition';

const hubStableIdFor = ({ hubNamespace, hubName }) => `${hubNamespace}hubDefinition/${hubName}`;

// The hub's own node. It says what its cards hold and what they were made from.
const makeHubDefinition = ({ hubFacts, hubVersion, standardFacts, rootNode }) => {
	const { hubName, hubDisplayName, hubNamespace, canonicalKeyName, canonicalKeyMinted, rangeAddressing, rootFieldNames, provenanceLabel } =
		hubFacts;
	const stableId = hubStableIdFor(hubFacts);
	const rootFact = (factName) => rootNode.propertyByName[rootFieldNames[factName]];

	return assembleNode({
		standardFacts,
		role,
		labelList: [role],
		stableId,
		propertyByName: {
			name: hubDisplayName,
			uri: stableId,
			hubName,
			displayName: hubDisplayName,
			version: hubVersion,
			namespace: hubNamespace,
			canonicalKeyName,
			canonicalKeyMinted,
			slotProfile: JSON.stringify({
				cardStructureVersion,
				addressSignatureFieldOrder: cardNameFieldOrder,
				termAddressSignatureFieldOrder: termCardNameFieldOrder,
				fieldList: fieldList.filter((field) => field.rangeAddressing === undefined || field.rangeAddressing === rangeAddressing),
			}),
			sourceProvenance: JSON.stringify({
				standardKey: rootFact('standardKey'),
				snapshotKey: rootFact('snapshotKey'),
				publishedVersion: rootFact('publishedVersion'),
				sourceVersion: rootFact('version'),
				sourceUrl: rootFact('sourceUrl'),
				...provenanceLabel,
			}),
		},
	});
};

module.exports = { makeHubDefinition, hubStableIdFor };
