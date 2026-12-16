'use strict';

// A made-up standard that links to the made-up hub in two ways: by a judge, and by what it states.

const bridgeFacts = require('./bridgeFacts.json');

const findStatedLinks = ({ blockByStandardKey }, callback) => {
	const statedLinkList = [...blockByStandardKey.toysource.nodeByStableId.values()]
		.filter(({ propertyByName }) => propertyByName.sameAs)
		.map(({ stableId, propertyByName }) => ({
			subjectStableId: stableId,
			statedTarget: propertyByName.sameAs,
			sourcePredicate: 'owl:sameAs',
			foundAt: 'sameAs:0',
		}));
	callback('', { statedLinkList });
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
