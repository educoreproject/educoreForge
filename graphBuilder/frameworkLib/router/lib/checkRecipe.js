'use strict';

// Asks whether a recipe can be made at all, before anything is forged or bought. These are the
// questions its validator can't answer: they need the plugins and the starting manifest.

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

// checkRecipe({ recipe, baseBlockRefIdByStandardKey, callPlugin, listPlugins }, callback)
//     -> for each of the recipe's bridges, the pairings its source lists for its target
const checkRecipe = ({ recipe, baseBlockRefIdByStandardKey, callPlugin, listPlugins }, callback) => {
	const faultList = [
		...listUnknownStandards({ recipe, listPlugins }),
		...listMissingBases({ recipe, baseBlockRefIdByStandardKey }),
	];
	if (faultList.length > 0) {
		callback(`${moduleName}: ${faultList.join('; ')}`);
		return;
	}

	const findPairings = ({ source, target }, done) => {
		const localCallback = (err, { pairingList = [] } = {}) => {
			const wantedList = pairingList.filter(({ targetStandardKey }) => targetStandardKey === target);
			done(err || (wantedList.length === 0 && `${source} lists no bridge to ${target}`) || '', wantedList);
		};
		callPlugin({ pluginKind: 'bridge', pluginName: source, methodName: 'listPairings' }, localCallback);
	};
	runAtMost({ limit: 1, itemList: recipe.bridgeList, worker: findPairings }, (err, pairingListList) =>
		callback(err && `${moduleName}: ${err}`, pairingListList),
	);
};

module.exports = { checkRecipe };
