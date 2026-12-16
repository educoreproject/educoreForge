'use strict';

// PESC-LD's links. It uses terms of CEDS and CTDL as its own: the prefix of termCurie says whose a term
// is, so those links are read, not judged. The judge is asked only about the terms that PESC made.

const bridgeFacts = require('./bridgeFacts.json');
const { targetStandardKeyByPrefix, ownPrefixPattern, reasonByUnlinkedPrefix } = require('./bridgeData/targetByPrefix.json');
const termRowIdList = require('./bridgeData/pescldPescTermRowSubjects.json');
const termShapeIdList = require('./bridgeData/pescldPescTermShapeSubjects.json');
const { standardKey } = require('./standardFacts.json');

const ownPrefix = new RegExp(ownPrefixPattern);

const isPlaced = (prefix) => prefix in targetStandardKeyByPrefix || prefix in reasonByUnlinkedPrefix || ownPrefix.test(prefix);

const findStatedLinks = ({ pairing, blockByStandardKey }, callback) => {
	const termList = [...blockByStandardKey[standardKey].nodeByStableId.values()]
		.filter(({ propertyByName: { termCurie } }) => termCurie !== undefined)
		.map(({ stableId, propertyByName: { termCurie } }) => ({ stableId, termCurie, prefix: termCurie.split(':')[0] }));

	const unplaced = termList.find(({ prefix }) => !isPlaced(prefix));
	if (unplaced) {
		callback(`${unplaced.stableId}: there is no rule for the prefix of ${unplaced.termCurie}`);
		return;
	}

	const statedLinkList = termList
		.filter(({ prefix }) => targetStandardKeyByPrefix[prefix] === pairing.targetStandardKey)
		.map(({ stableId, termCurie }) => ({
			subjectStableId: stableId,
			statedTarget: termCurie,
			sourcePredicate: 'owl:sameAs',
			foundAt: `termCurieChannel:${stableId}`,
		}));
	callback('', { statedLinkList });
};

const moduleFunction =
	() =>
	({ pluginLib }) =>
		pluginLib.makeListedBridge({
			bridgeFacts,
			subjectIdListByFileName: {
				'bridgeData/pescldPescTermRowSubjects.json': termRowIdList,
				'bridgeData/pescldPescTermShapeSubjects.json': termShapeIdList,
			},
			changes: { findStatedLinks },
		});

module.exports = moduleFunction();
