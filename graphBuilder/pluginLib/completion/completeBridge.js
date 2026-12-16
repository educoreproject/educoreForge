'use strict';

// Gives a bridge plugin the methods it didn't write. A plugin that only answers for a target needs
// none: it has no bridges of its own, hides nothing from a judge, and an element that another
// standard names is the node with that stableId.

// These are called only for a pairing the plugin lists, so there an empty answer is never right.
const missingMethod = (methodName) => (request, callback) =>
	callback(`the plugin has a pairing that needs ${methodName}, and doesn't have it`);

const resolveByStableId = ({ statedTargetList, block }, callback) =>
	callback('', {
		targetStableIdList: statedTargetList.map((statedTarget) =>
			block.nodeByStableId.has(statedTarget) ? statedTarget : null,
		),
	});

const completeBridge = (methods) => ({
	listPairings: (request, callback) => callback('', { pairingList: [] }),
	describeAsTarget: (request, callback) => callback('', { candidateNoun: null, forbiddenPatternList: [] }),
	chooseSubjects: missingMethod('chooseSubjects'),
	describeElements: missingMethod('describeElements'),
	findStatedLinks: missingMethod('findStatedLinks'),
	resolveStatedTarget: resolveByStableId,
	...methods,
});

module.exports = completeBridge;
