'use strict';

// Has one pair of a recipe bridged, and tells what the run's result and the manifest say of it.

const { nameForPeople } = require('../../../choosePairings');
const { memberSentence } = require('../../../memberSentence');

// A family's links have no pairing of their own in the record: there the block says where they came from.
const bridgeNameOf = (pairing) =>
	pairing.matchBasis === 'structural' ? pairing.provenanceSource : nameForPeople(pairing);

// bridgePair({ source, target, pairingList, request, bridge, stores }, callback)
//     -> { pairingEntryList, memberList: [{ schemaBlockRefId, description }] }
const bridgePair = ({ source, target, pairingList, request, bridge, stores }, callback) => {
	bridge.run({ sourceKey: source, targetKey: target, ...request }, (bridgeErr, bridged) => {
		if (bridgeErr) {
			callback(bridgeErr);
			return;
		}
		const { pairingReportList } = bridged;
		// a pairing that found no link made no block
		const madeList = pairingReportList.filter(({ schemaBlockRefId }) => schemaBlockRefId !== null);
		const schemaBlockRefIdList = madeList.map(({ schemaBlockRefId }) => schemaBlockRefId);

		stores.getBlockRowList({ schemaBlockRefIdList }, (err, blockRowList) => {
			if (err) {
				callback(err);
				return;
			}
			callback('', {
				pairingEntryList: pairingReportList.map((pairingReport) => ({ source, target, ...pairingReport })),
				memberList: blockRowList.map(({ schemaBlockRefId, blockType, subject }, index) => {
					const pairing = pairingList.find((listed) => nameForPeople(listed) === madeList[index].pairingName);
					return {
						schemaBlockRefId,
						description: memberSentence({
							blockType,
							subject,
							recipeName: request.recipeName,
							bridgeName: bridgeNameOf(pairing),
						}),
					};
				}),
			});
		});
	});
};

module.exports = { bridgePair };
