'use strict';

// CTDL's links. Its terms say themselves which CEDS terms they correspond to.

const bridgeFacts = require('./bridgeFacts.json');

const findStatedLinks = ({ pairing, blockByStandardKey }, callback) => {
	const { sourceStandardKey } = bridgeFacts.pairingList[0];
	const correspondenceList = [...blockByStandardKey[sourceStandardKey].nodeByStableId.values()]
		.filter(({ propertyByName }) => propertyByName.declaredCorrespondenceList !== undefined)
		.flatMap(({ stableId, propertyByName }) =>
			JSON.parse(propertyByName.declaredCorrespondenceList).map(({ predicate, target }, index) => ({
				subjectStableId: stableId,
				statedTarget: target,
				sourcePredicate: predicate,
				foundAt: `declaredCorrespondenceChannel:${index}`,
			})),
		);

	// Each begins with the standard it names.
	const unplaced = correspondenceList.find(
		({ statedTarget }) => !statedTarget.startsWith(`${pairing.targetStandardKey}:`),
	);
	if (unplaced) {
		const { subjectStableId, statedTarget } = unplaced;
		callback(`${subjectStableId}: there is no rule for the correspondence to ${statedTarget}`);
		return;
	}
	callback('', { statedLinkList: correspondenceList });
};

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.makeListedBridge({
			bridgeFacts,
			subjectIdListByFileName: {},
			changes: { findStatedLinks },
		});

module.exports = moduleFunction();
