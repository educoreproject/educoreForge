'use strict';

// SCD's links. It uses other standards' terms as its own: the term's address says whose it is, so
// those links are read, not judged.

const bridgeFacts = require('./bridgeFacts.json');
const { targetByNamespace, reasonByUnlinkedNamespace } = require('./bridgeData/targetByNamespace.json');
const judgedIdList = require('./bridgeData/scdJudgedSubjectIdList.json');
const borrowedJudgedIdList = require('./bridgeData/scdBorrowedJudgedSubjectIdList.json');

const findStatedLinks = ({ pairing, blockByStandardKey }, callback) => {
	const { sourceStandardKey } = bridgeFacts.pairingList[0];
	const termNodeList = [...blockByStandardKey[sourceStandardKey].nodeByStableId.values()].filter(
		({ propertyByName: { termNamespace } }) => termNamespace !== undefined,
	);

	const isPlaced = ({ propertyByName: { termNamespace, termIri } }) => {
		const target = targetByNamespace[termNamespace];
		return target ? termIri.startsWith(target.addressStart) : termNamespace in reasonByUnlinkedNamespace;
	};
	const unplaced = termNodeList.find((node) => !isPlaced(node));
	if (unplaced) {
		const { termNamespace, termIri } = unplaced.propertyByName;
		callback(`${unplaced.stableId}: there is no rule for the term ${termIri} of namespace ${termNamespace}`);
		return;
	}

	const statedLinkList = termNodeList
		.map((node) => ({ node, target: targetByNamespace[node.propertyByName.termNamespace] }))
		.filter(({ target }) => target && target.targetStandardKey === pairing.targetStandardKey)
		.map(({ node, target: { addressStart, statedTargetStart } }) => ({
			subjectStableId: node.stableId,
			statedTarget: `${statedTargetStart}${node.propertyByName.termIri.slice(addressStart.length)}`,
			sourcePredicate: 'owl:sameAs',
			foundAt: 'termIriReuseChannel:0',
		}));
	callback('', { statedLinkList });
};

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.makeListedBridge({
			bridgeFacts,
			subjectIdListByFileName: {
				'bridgeData/scdJudgedSubjectIdList.json': judgedIdList,
				'bridgeData/scdBorrowedJudgedSubjectIdList.json': borrowedJudgedIdList,
			},
			changes: { findStatedLinks },
		});

module.exports = moduleFunction();
