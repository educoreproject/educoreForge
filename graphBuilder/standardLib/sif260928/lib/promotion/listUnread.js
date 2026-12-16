'use strict';

// What the graph has and neither the rebuilding reads nor derivedNames.json knows, as statements.
// The file says no such thing, so each counts as invented.

const { everywhere, propertyNameListByLabel, edgePropertyNameListByEdgeType } = require('./derivedNames.json');

const sayUnread = (...partList) => ({ statementKey: ['unread', ...partList].join('|'), statement: {} });

const listUnread = ({ nodeList, edgeList, readNameListByLabel, findLabel, stableUriPropertyName }) => {
	const listOfProperties = ({ place, propertyByName, knownNames }) =>
		Object.entries(propertyByName)
			.filter(([propertyName]) => !knownNames.has(propertyName))
			.map(([propertyName, found]) => sayUnread(place, propertyName, JSON.stringify(found)));

	const ofNode = ({ stableId, labels, propertyByName }) => {
		const label = findLabel(labels);
		return label
			? listOfProperties({
					place: stableId,
					propertyByName,
					knownNames: new Set([
						...everywhere,
						...propertyNameListByLabel[label],
						...(readNameListByLabel[label] || []),
						stableUriPropertyName,
					]),
				})
			: [sayUnread(stableId)];
	};

	const ofEdge = ({ edgeType, fromStableId, toStableId, propertyByName = {} }) => {
		const place = `${fromStableId} ${edgeType} ${toStableId}`;
		const knownNameList = edgePropertyNameListByEdgeType[edgeType];
		return knownNameList
			? listOfProperties({ place, propertyByName, knownNames: new Set(['provenanceTier', ...knownNameList]) })
			: [sayUnread(place)];
	};

	return [...nodeList.flatMap(ofNode), ...edgeList.flatMap(ofEdge)];
};

module.exports = { listUnread, sayUnread };
