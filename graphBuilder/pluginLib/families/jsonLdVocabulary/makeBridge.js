'use strict';

// The bridge of a vocabulary that is published in several files. Each term's crossRefs name terms of
// the other files. A reference is either part of the structure (which class has which property) or a
// correspondence (these two terms mean the same). familyLocatorTable.json says which is which.

const { structureLocatorList, correspondenceLocatorList } = require('./familyLocatorTable.json');

const structureLocatorSet = new Set(structureLocatorList.map(({ locator }) => locator));
const correspondenceLocatorSet = new Set(correspondenceLocatorList);
const otherDirection = { sourceToTarget: 'targetToSource', targetToSource: 'sourceToTarget' };

const readReferences = ({ block }) =>
	[...block.nodeByStableId.values()]
		.filter(({ propertyByName: { crossRefs } }) => crossRefs !== undefined)
		.flatMap(({ stableId, propertyByName: { crossRefs } }) =>
			JSON.parse(crossRefs).map(({ raw, locator }, place) => ({ stableId, raw, locator, place })),
		);

const findUnlisted = (referenceList) =>
	referenceList.find(
		({ locator }) => !structureLocatorSet.has(locator) && !correspondenceLocatorSet.has(locator),
	);

// --------------------------------------------------
// STRUCTURE

// A term is named by its stableId or its uri.
const makeTermFinder = ({ block }) => {
	const stableIdByName = new Map();
	block.nodeByStableId.forEach(({ stableId, propertyByName: { uri } }) => {
		stableIdByName.set(uri, stableId);
	});
	block.nodeByStableId.forEach(({ stableId }) => stableIdByName.set(stableId, stableId));
	return (name) => stableIdByName.get(name);
};

// Both files' references count. Most name a term of neither: a data type, or another vocabulary.
// When two make the same link, the earlier row of the table stands.
const findStructureLinks = ({ sourceBlock, targetBlock, sourceReferenceList, targetReferenceList }) => {
	const findInSource = makeTermFinder({ block: sourceBlock });
	const findInTarget = makeTermFinder({ block: targetBlock });

	return structureLocatorList.flatMap(({ locator, edgeType, direction }) => {
		const hasLocator = (reference) => reference.locator === locator;
		const fromSourceList = sourceReferenceList.filter(hasLocator).map(({ stableId, raw }) => ({
			subjectStableId: stableId,
			statedTarget: findInTarget(raw),
			direction,
		}));
		const fromTargetList = targetReferenceList.filter(hasLocator).map(({ stableId, raw }) => ({
			subjectStableId: findInSource(raw),
			statedTarget: stableId,
			direction: otherDirection[direction],
		}));
		return [...fromSourceList, ...fromTargetList]
			.filter(({ subjectStableId, statedTarget }) => subjectStableId && statedTarget)
			.map((link) => ({ ...link, sourcePredicate: locator, foundAt: locator, edgeType }));
	});
};

// --------------------------------------------------
// CORRESPONDENCE

const findCorrespondences = ({ sourceReferenceList, statedTargetStart }) =>
	sourceReferenceList
		.filter(({ locator, raw }) => correspondenceLocatorSet.has(locator) && raw.startsWith(statedTargetStart))
		.map(({ stableId, raw, locator, place }) => ({
			subjectStableId: stableId,
			statedTarget: raw,
			sourcePredicate: locator,
			foundAt: `crossRefCorrespondenceChannel:${place}`,
		}));

const makeBridge = ({ pluginLib }) => ({ bridgeFacts, subjectIdListByFileName }) => {
	const findStatedLinks = ({ pairing, blockByStandardKey }, callback) => {
		const { sourceStandardKey, statedTargetStart } = bridgeFacts.pairingList.find(
			({ pairingName }) => pairingName === pairing.pairingName,
		);
		const sourceBlock = blockByStandardKey[sourceStandardKey];
		const targetBlock = blockByStandardKey[pairing.targetStandardKey];
		const sourceReferenceList = readReferences({ block: sourceBlock });
		const targetReferenceList = readReferences({ block: targetBlock });

		const unlisted = findUnlisted([...sourceReferenceList, ...targetReferenceList]);
		if (unlisted) {
			callback(`${unlisted.stableId}: the family table has no row for the locator ${unlisted.locator}`);
			return;
		}
		callback('', {
			statedLinkList:
				pairing.matchBasis === 'structural'
					? findStructureLinks({ sourceBlock, targetBlock, sourceReferenceList, targetReferenceList })
					: findCorrespondences({ sourceReferenceList, statedTargetStart }),
		});
	};

	return pluginLib.makeListedBridge({ bridgeFacts, subjectIdListByFileName, changes: { findStatedLinks } });
};

module.exports = makeBridge;
