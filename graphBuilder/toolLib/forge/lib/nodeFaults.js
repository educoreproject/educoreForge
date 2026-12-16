'use strict';

const { pluginRoleList, edgeTypeList } = require('../../../pluginLib/vocabulary/vocabulary.json');

const isObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);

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
		const nullName = Object.keys(carriedProperties).find((propertyName) => carriedProperties[propertyName] === null);

		return textOfWrong([
			[!pluginRoleList.includes(role), `the role ${role} isn't in the vocabulary`],
			[!perStandardLabel, 'it has no perStandardLabel'],
			[!isCleanStableId({ stableId }), "its ID doesn't match stableIdPattern"],
			[isUsed, 'its ID was used before'],
			[!structural.parentId || !structural.path, 'it has no parentId or no path'],
			[name === '' || name === null, 'its name is empty'],
			[description === '' || description === null, 'its description is empty'],
			[ownedName !== undefined, `the carried property ${ownedName} has a name the tool owns`],
			[nullName !== undefined, `the carried property ${nullName} is null`],
			[Boolean(searchTextElement && structural.owningName), 'it has both a searchTextElement and an owningName'],
		]);
	};

	const findEdgeFaults = ({ edgeType, fromStableId, toStableId, edgeProperties }) =>
		textOfWrong([
			[!edgeTypeList.includes(edgeType), `the edge type ${edgeType} isn't in the vocabulary`],
			[!fromStableId || !toStableId, 'an end is missing'],
			[edgeProperties !== undefined && !isObject(edgeProperties), "its properties aren't an object"],
		]);

	return { isCleanStableId, findNodeFaults, findEdgeFaults };
};

module.exports = moduleFunction;
