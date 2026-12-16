'use strict';

// The use cases' links: to the elements of other standards that they cite.

const bridgeFacts = require('./bridgeFacts.json');
const { findCitedElements } = require('./lib/findCitedElements');

const moduleFunction =
	() =>
	({ pluginLib }) => {
		const findStatedLinks = ({ pairing, blockByStandardKey }, callback) => {
			const { nodeList } = pluginLib.readNodes({
				block: blockByStandardKey.usecase,
				roleList: ['DmeExternalReference'],
			});
			const { err, statedLinkList } = findCitedElements({
				referenceList: nodeList,
				citationRuleList: bridgeFacts.pairingList,
				targetStandardKey: pairing.targetStandardKey,
			});
			callback(err, { statedLinkList });
		};

		return pluginLib.makeListedBridge({ bridgeFacts, subjectIdListByFileName: {}, changes: { findStatedLinks } });
	};

module.exports = moduleFunction();
