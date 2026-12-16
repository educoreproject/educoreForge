'use strict';

// Gives a bridge plugin the methods it didn't write. They say: no bridges to others, nothing hidden
// from a judge, and an element named by another standard is the node with that stableId.

const resolveByStableId = ({ statedTargetList, block }, callback) =>
	callback('', {
		targetStableIdList: statedTargetList.map((statedTarget) =>
			block.nodeByStableId.has(statedTarget) ? statedTarget : null,
		),
	});

const completeBridge = (methods) => ({
	listPairings: (request, callback) => callback('', { pairingList: [] }),
	describeAsTarget: (request, callback) => callback('', { candidateNoun: null, forbiddenPatternList: [] }),
	chooseSubjects: (request, callback) => callback('', { subjectList: [] }),
	describeElements: (request, callback) => callback('', { descriptionList: [] }),
	findStatedLinks: (request, callback) => callback('', { statedLinkList: [] }),
	resolveStatedTarget: resolveByStableId,
	...methods,
});

module.exports = completeBridge;
