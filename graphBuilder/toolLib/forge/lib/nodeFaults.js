'use strict';

const { pluginRoleList, edgeTypeList } = require('../../../pluginLib/vocabulary/vocabulary.json');

const isObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);

const isPlainValue = (value) => ['string', 'boolean'].includes(typeof value) || Number.isFinite(value);

// A property holds a text, a number, a truth value, or a list of one of these kinds.
const isProperty = (value) =>
	Array.isArray(value) ? value.every((item) => isPlainValue(item) && typeof item === typeof value[0]) : isPlainValue(value);

// What is undefined is left out later, so it may be given.
const findWrongProperties = (propertyByName) =>
	Object.entries(propertyByName)
		.filter(([, value]) => value !== undefined && !isProperty(value))
		.map(([propertyName]) => `its property ${propertyName} isn't a text, a number, a truth value or a list of one of these`);

const isWrongText = (text) => text !== undefined && (typeof text !== 'string' || text === '');

const textOfWrong = (candidateList) => candidateList.filter(([isWrong]) => isWrong).map(([, text]) => text);

// What is wrong with a node or an edge as the plugin asked for it. An empty list when nothing is.
const moduleFunction = ({ standardFacts }) => {
	const { pattern, trimmed } = standardFacts.stableIdPattern;
	const stableIdExpression = new RegExp(pattern);
	const ownedNameList = [
		'_id',
		'_source',
		'name',
		'role',
		'searchText',
		'parentId',
		'path',
		standardFacts.stableUriPropertyName,
	];

	const isCleanStableId = ({ stableId }) =>
		typeof stableId === 'string' && (!trimmed || stableId === stableId.trim()) && stableIdExpression.test(stableId);

	const findNodeFaults = ({ nodeRequest, isUsed }) => {
		const { role, perStandardLabel, stableId, name, description, structural = {}, carriedProperties = {} } = nodeRequest;
		const { searchTextElement } = nodeRequest;
		const ownedName = Object.keys(carriedProperties).find((propertyName) => ownedNameList.includes(propertyName));

		const wrongList = textOfWrong([
			[!pluginRoleList.includes(role), `the role ${role} isn't in the vocabulary`],
			[!perStandardLabel, 'it has no perStandardLabel'],
			[!isCleanStableId({ stableId }), "its ID doesn't match stableIdPattern"],
			[isUsed, 'its ID was used before'],
			[!structural.parentId || !structural.path, 'it has no parentId or no path'],
			[isWrongText(name), "its name is empty or isn't text"],
			[[description].flat().some(isWrongText), "its description is empty or isn't text"],
			[ownedName !== undefined, `the carried property ${ownedName} has a name the tool owns`],
			[Boolean(searchTextElement && structural.owningName), 'it has both a searchTextElement and an owningName'],
		]);
		return [...wrongList, ...findWrongProperties(carriedProperties)];
	};

	const findEdgeFaults = ({ edgeType, fromStableId, toStableId, edgeProperties = {} }) => [
		...textOfWrong([
			[!edgeTypeList.includes(edgeType), `the edge type ${edgeType} isn't in the vocabulary`],
			[!fromStableId || !toStableId, 'an end is missing'],
			[!isObject(edgeProperties), "its properties aren't an object"],
		]),
		...(isObject(edgeProperties) ? findWrongProperties(edgeProperties) : []),
	];

	return { isCleanStableId, findNodeFaults, findEdgeFaults };
};

module.exports = moduleFunction;
