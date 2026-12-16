'use strict';

// SCD 2022's links to the newer draft, SCD. Each row goes to the row with the same class and name there,
// and those make up its ID. Neither edition says so: the rule is ours.

const bridgeFacts = require('./bridgeFacts.json');
const { pairedRoleList, ownIdStart, targetIdStart } = require('./bridgeData/editionPairing.json');
const { standardKey } = require('./standardFacts.json');

const moduleFunction =
	() =>
	({ pluginLib }) => {
		const findStatedLinks = ({ blockByStandardKey }, callback) => {
			const { nodeList } = pluginLib.readNodes({ block: blockByStandardKey[standardKey], roleList: pairedRoleList });
			callback('', {
				statedLinkList: nodeList.map(({ stableId }) => ({
					subjectStableId: stableId,
					statedTarget: `${targetIdStart}${stableId.slice(ownIdStart.length)}`,
					sourcePredicate: 'edc:revisedAs',
					foundAt: 'editionRowChannel:0',
				})),
			});
		};

		return pluginLib.makeListedBridge({ bridgeFacts, subjectIdListByFileName: {}, changes: { findStatedLinks } });
	};

module.exports = moduleFunction();
