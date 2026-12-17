'use strict';

// derivedHubCards: one row for each hub card of a base block, for the hub and domain listings.
// A card is a node labelled HubReference whose address is a meaning. The label decides, not the
// address: a hub definition's address reads as a meaning too.

const { readMeaningAddress } = require('../../../../frameworkLib/addresses/readMeaningAddress');
const { firstValueOf, isFilledText, filledTextOrNull } = require('./rowValues');
const { hubCardLabel, hubCardDefinitionPropertyListByTier } = require('./derivedRowRules.json');

// Gives { error, hubCardRow }; hubCardRow is undefined for a node that is not a card.
const hubCardRow = ({ schemaBlockRefId, record }) => {
	if (!Array.isArray(record.labels) || !record.labels.includes(hubCardLabel)) {
		return { error: '' };
	}
	const meaning = readMeaningAddress({ address: record.stableId });
	if (meaning.error) {
		return { error: '' };
	}
	const properties = record.properties || {};
	const referenceTier = firstValueOf(properties.referenceTier);
	const definitionPropertyList = hubCardDefinitionPropertyListByTier[referenceTier];
	if (!Array.isArray(definitionPropertyList)) {
		return {
			error: `block ${schemaBlockRefId}: card ${record.stableId} has the reference tier ${JSON.stringify(referenceTier)}, which derivedRowRules.json does not list`,
		};
	}
	const textOf = (propertyName) => filledTextOrNull(firstValueOf(properties[propertyName]));
	const definitionName = definitionPropertyList.find((propertyName) => isFilledText(firstValueOf(properties[propertyName])));
	return {
		error: '',
		hubCardRow: {
			schemaBlockRefId,
			meaningIri: record.stableId,
			hubSegment: meaning.hubSegment,
			hubReleaseSegment: meaning.hubReleaseSegment,
			hubName: textOf('hubName'),
			hubVersion: textOf('hubVersion'),
			label: textOf('name'),
			definition: definitionName === undefined ? null : firstValueOf(properties[definitionName]),
			propertyName: textOf('propertyName'),
			propertyKey: textOf('propertyKey'),
			referenceTier,
			domainId: textOf('domainId'),
			domainName: textOf('domainName'),
			domainUri: textOf('domainUri'),
			domainDefinition: textOf('domainDefinition'),
		},
	};
};

module.exports = { hubCardRow };
