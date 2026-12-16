'use strict';

// Finds the elements that SEDM says are CEDS elements: its "Global ID (CEDS)" column, carried as
// globalIdText, holds the six digits of a CEDS property.

const cedsDigits = /^\d{6}$/;

// The working group's word for an element that CEDS doesn't have yet.
const notInCedsYet = 'Proposed';

const findStatedIdentities = ({ elementList }) => {
	const statedList = elementList
		.map(({ stableId, propertyByName: { globalIdText } }) => ({ stableId, globalIdText }))
		.filter(({ globalIdText }) => globalIdText !== undefined && globalIdText !== notInCedsYet);

	const unreadable = statedList.find(({ globalIdText }) => !cedsDigits.test(globalIdText));
	if (unreadable) {
		const { stableId, globalIdText } = unreadable;
		return { err: `${stableId}: the global ID "${globalIdText}" isn't six digits`, statedLinkList: [] };
	}

	const statedLinkList = statedList.map(({ stableId, globalIdText }) => ({
		subjectStableId: stableId,
		statedTarget: `ceds:P${globalIdText}`,
		sourcePredicate: 'owl:sameAs',
		foundAt: `identifierCurieChannel:${stableId}`,
	}));
	return { err: '', statedLinkList };
};

module.exports = { findStatedIdentities };
