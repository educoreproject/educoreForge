'use strict';

// Compares what a run says it made or kept with the gold's blocks. It looks only at the run's own
// entries for its standards, layers and pairings. A block that a manifest merely carried over, or
// that lay in the database all along, is not proof that this program can make it.

const placeText = ({ blockType, standardKey, layerKey, source, target, pairingName }) =>
	({
		standardBase: () => `base ${standardKey}`,
		layer: () => `layer ${standardKey}, ${layerKey}`,
		relationship: () => `bridge ${source} to ${target}, ${pairingName}`,
	})[blockType]();

// Every entry of the result as { place, schemaBlockRefId, ... }
const listEntries = ({ standardList, layerList, pairingList }) =>
	[
		...standardList.map((entry) => ({ blockType: 'standardBase', ...entry })),
		...layerList.map((entry) => ({ blockType: 'layer', ...entry })),
		...pairingList.map((entry) => ({ blockType: 'relationship', ...entry })),
	].map((entry) => ({ ...entry, place: placeText(entry) }));

// The gold's blocks for what the recipe asks for. The recipe is asked, not the result: a result that
// lost an entry would not miss it.
const isAskedFor =
	({ standardList, bridgeList }) =>
	({ blockType, standardKey, source, target }) =>
		blockType === 'relationship'
			? bridgeList.some((pair) => pair.source === source && pair.target === target)
			: standardList.includes(standardKey);

// --------------------------------------------------
// ONE BLOCK

const countNameListByType = { standardBase: ['nodeCount', 'edgeCount'], layer: [], relationship: ['edgeCount'] };

const listFaults = ({ goldBlock, entry }) => {
	if (!entry) {
		return ['the run does not say that it made or kept it'];
	}
	const { schemaBlockRefId, alreadySaved, askedCount } = entry;
	return [
		...(typeof alreadySaved === 'boolean' ? [] : ['the run does not say whether it was saved already']),
		...countNameListByType[goldBlock.blockType]
			.filter((countName) => entry[countName] !== goldBlock[countName])
			.map((countName) => `${countName} is ${entry[countName]}, and the gold's is ${goldBlock[countName]}`),
		...(askedCount ? [`${askedCount} questions had no saved answer and were asked`] : []),
		...(schemaBlockRefId === goldBlock.schemaBlockRefId
			? []
			: [`its ID is ${schemaBlockRefId}, and the gold's is ${goldBlock.schemaBlockRefId}`]),
	];
};

// --------------------------------------------------
// compareResultWithGold({ result, recipe, goldBlockList })
//     -> { comparedList: [{ place, faultList }], extraPlaceList, goldCount }

const compareResultWithGold = ({ result, recipe, goldBlockList }) => {
	const entryByPlace = new Map(listEntries(result).map((entry) => [entry.place, entry]));

	const comparedList = goldBlockList.filter(isAskedFor(recipe)).map((goldBlock) => {
		const place = placeText(goldBlock);
		return { place, faultList: listFaults({ goldBlock, entry: entryByPlace.get(place) }) };
	});

	const goldPlaces = new Set(goldBlockList.map(placeText));
	return {
		comparedList,
		// a pairing without links has no block, here or in the gold
		extraPlaceList: [...entryByPlace.values()]
			.filter(({ place, schemaBlockRefId }) => schemaBlockRefId !== null && !goldPlaces.has(place))
			.map(({ place }) => place),
		goldCount: goldBlockList.length,
	};
};

module.exports = { compareResultWithGold };
