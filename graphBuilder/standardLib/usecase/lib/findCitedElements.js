'use strict';

// Finds the elements of one other standard that the use cases cite.
//
// A use case cites by name: standard CEDS, identifier P000033. Each such citation has a reference
// node, with the ID written out. citationRuleList says which of our standards each name means, and
// how its ID is stated to it. A whole standard, an element that its standard doesn't have yet, and
// a standard that we keep no graph of lead nowhere.

const findCitedElements = ({ referenceList, citationRuleList, targetStandardKey }) => {
	const citedList = referenceList.filter(
		({ propertyByName: { referenceKind, resolutionAnchor, linkageStatus } }) =>
			referenceKind === 'element' && resolutionAnchor === 'graph' && linkageStatus === 'linked',
	);
	const findRule = ({ propertyByName }) =>
		citationRuleList.find(
			({ citedStandard, addressStart }) =>
				citedStandard === propertyByName.citedStandard && propertyByName.citedStableId.startsWith(addressStart),
		);

	const unplaced = citedList.find((reference) => !findRule(reference));
	if (unplaced) {
		const { citedStandard, citedIdentifier } = unplaced.propertyByName;
		return { err: `${unplaced.stableId}: there is no rule for ${citedStandard}'s ${citedIdentifier}`, statedLinkList: [] };
	}

	const statedLinkList = citedList
		.map((reference) => ({ reference, rule: findRule(reference) }))
		.filter(({ rule }) => rule.targetStandardKey === targetStandardKey)
		.map(({ reference: { stableId, propertyByName }, rule: { addressStart, statedTargetStart } }) => ({
			subjectStableId: stableId,
			statedTarget: `${statedTargetStart}${propertyByName.citedStableId.slice(addressStart.length)}`,
			sourcePredicate: 'edc:cites',
			foundAt: 'citationChannel:0',
		}));
	return { err: '', statedLinkList };
};

module.exports = { findCitedElements };
