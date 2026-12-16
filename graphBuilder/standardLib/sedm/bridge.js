'use strict';

// SEDM's links. To CEDS it states them itself. To CTDL a judge finds them.

const bridgeFacts = require('./bridgeFacts.json');
const { findStatedIdentities } = require('./lib/findStatedIdentities');

const moduleFunction =
	() =>
	({ pluginLib }) => {
		const findStatedLinks = ({ blockByStandardKey }, callback) => {
			const { nodeList } = pluginLib.readNodes({ block: blockByStandardKey.sedm, label: 'SedmElement' });
			const { err, statedLinkList } = findStatedIdentities({ elementList: nodeList });
			callback(err, { statedLinkList });
		};

		return pluginLib.makeListedBridge({ bridgeFacts, subjectIdListByFileName: {}, changes: { findStatedLinks } });
	};

module.exports = moduleFunction();
