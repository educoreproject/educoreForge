'use strict';

// Asks whether a recipe can be made at all, before anything is forged or bought. These are the
// questions its validator can't answer: they need the plugins and the starting manifest.

const { choosePairings } = require('../../choosePairings');
const { runAtMost } = require('../../runAtMost');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const listUnknownStandards = ({ recipe, listPlugins }) => {
	const knownList = listPlugins({ pluginKind: 'forge' });
	const unknownList = recipe.standardList.filter((standardKey) => !knownList.includes(standardKey));
	return unknownList.length === 0
		? []
		: [`there is no standard ${unknownList.join(', nor ')}. There are: ${knownList.join(', ')}`];
};

const listMissingBases = ({ recipe, baseBlockRefIdByStandardKey }) => {
	const hasBase = (standardKey) =>
		recipe.standardList.includes(standardKey) || baseBlockRefIdByStandardKey[standardKey] !== undefined;
	const bridgedList = [...new Set(recipe.bridgeList.flatMap(({ source, target }) => [source, target]))];
	return bridgedList
		.filter((standardKey) => !hasBase(standardKey))
		.map((standardKey) => `${standardKey} is bridged, and is neither in standardList nor in the starting manifest`);
};

// A misspelled judge or wording is found here, and not after an hour of forging.
const listUnknownParts = ({ recipe, listPlugins }) =>
	[
		{ fieldName: 'judgeName', pluginKind: 'judge' },
		{ fieldName: 'questionFormName', pluginKind: 'question' },
	].flatMap(({ fieldName, pluginKind }) => {
		const knownList = listPlugins({ pluginKind });
		return recipe.bridgeList
			.map((bridgeEntry) => bridgeEntry[fieldName])
			.filter((partName) => partName !== undefined && !knownList.includes(partName))
			.map((partName) => `there is no ${pluginKind} ${partName}. There are: ${knownList.join(', ')}`);
	});

// checkRecipe({ recipe, baseBlockRefIdByStandardKey, callPlugin, listPlugins }, callback)
//     -> for each of the recipe's bridges, the pairings that it is made from
const checkRecipe = ({ recipe, baseBlockRefIdByStandardKey, callPlugin, listPlugins }, callback) => {
	const faultList = [
		...listUnknownStandards({ recipe, listPlugins }),
		...listMissingBases({ recipe, baseBlockRefIdByStandardKey }),
		...listUnknownParts({ recipe, listPlugins }),
	];
	if (faultList.length > 0) {
		callback(`${moduleName}: ${faultList.join('; ')}`);
		return;
	}

	const findPairings = (bridgeEntry, done) => {
		const localCallback = (err, listed) => {
			if (err) {
				done(err);
				return;
			}
			const { fault, pairingList } = choosePairings({ ...bridgeEntry, ...listed });
			done(fault, pairingList);
		};
		callPlugin({ pluginKind: 'bridge', pluginName: bridgeEntry.source, methodName: 'listPairings' }, localCallback);
	};
	runAtMost({ limit: 1, itemList: recipe.bridgeList, worker: findPairings }, (err, pairingListList) =>
		callback(err && `${moduleName}: ${err}`, pairingListList),
	);
};

module.exports = { checkRecipe };
